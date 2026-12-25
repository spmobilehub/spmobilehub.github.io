(()=>{
  'use strict';
  const $=id=>document.getElementById(id), cfg=window.STORE_CONFIG;
  let client=null,key='',card=null,busy=false;
  const storeKey='spRewardPrivateAccessV1';
  const say=t=>$('rewardStatus').textContent=t;
  const valid=k=>/^[a-f0-9]{64}$/.test(k);
  const random=()=>Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    v=>v.toString(16).padStart(2,'0')
  ).join('');

  function storageGet(){
    try{return localStorage.getItem(storeKey)||''}
    catch{return ''}
  }

  function storageSet(v){
    try{
      if(v)localStorage.setItem(storeKey,v);
      else localStorage.removeItem(storeKey);
    }catch{
      if(v)say('Save your private access code.');
    }
  }

  async function rpc(name,params){
    if(!client)throw Error('Rewards service unavailable.');
    const {data,error}=await client.rpc(name,params);
    if(error)throw Error(error.message);
    return data;
  }

  function render(){
    $('rewardJoin').hidden=!!card;
    $('rewardCard').hidden=!card;

    const stamps=card?Number(card.stamps):0;
    const available=Math.floor(stamps/4);
    const progress=available?4:stamps%4;

    [...$('rewardStamps').children].forEach((s,i)=>{
      if(i<4){
        s.classList.toggle('done',i<progress);
        s.textContent=i<progress?'✓':String(i+1);
      }else{
        s.classList.toggle('ready',!!available);
      }
    });

    $('rewardStamps').setAttribute(
      'aria-label',
      progress+' of 4 stamps; '+available+' rewards available'
    );

    $('rewardProgress').textContent=card
      ?(available?available+' FREE glass reward available!'
      :progress+' / 4 stamps collected')
      :'Join free to start collecting stamps.';

    if(card){
      $('rewardCustomer').textContent=
        card.name+' • '+card.phone_mask+' • Card '+
        card.card_id.slice(0,8).toUpperCase();

      $('rewardTotals').textContent=
        'Available stamps: '+stamps+
        ' · Total collected: '+card.earned+
        ' · Rewards used: '+card.redeemed;

      $('rewardCode').textContent=key;
    }else{
      $('rewardCode').textContent='';
      $('rewardCustomer').textContent='';
      $('rewardTotals').textContent='';
    }
  }

  async function load(k,remember=true){
    const data=await rpc('sp_reward_get',{p_key:k});
    if(!data){
      key='';
      card=null;
      storageSet('');
      render();
      throw Error('Invalid access code. Ask the shop for help.');
    }
    key=k;
    card=data;
    if(remember)storageSet(k);
    render();
    say('Card updated.');
  }

  async function lock(fn){
    if(busy)return;
    busy=true;
    const buttons=[...$('loyalty').querySelectorAll('button')];
    buttons.forEach(b=>b.disabled=true);
    try{await fn()}
    catch(e){say(e.message||'Could not connect.')}
    finally{
      busy=false;
      buttons.forEach(b=>b.disabled=false);
    }
  }

  if(window.supabase&&cfg){
    client=window.supabase.createClient(cfg.url,cfg.key,{
      auth:{
        persistSession:false,
        autoRefreshToken:false,
        detectSessionInUrl:false,
        storageKey:'sp-rewards-customer-session'
      }
    });
  }

  // Requesting does not award a stamp; the shop verifies a paid bill.
  const requestButton=document.createElement('button');
  requestButton.type='button';
  requestButton.textContent='Request a stamp';
  requestButton.id='rewardRequestStamp';
  $('rewardRefresh').insertAdjacentElement('afterend',requestButton);
  async function requestStamp(){
    if(!card||!valid(key))throw Error('Open your rewards card first.');
    const data=await rpc('sp_reward_request_v1',{p_key:key});
    if(!data||data.status!=='pending')throw Error('Request not confirmed. Try again.');
    say('Stamp request sent. Show your paid bill to the shop.');
  }
  requestButton.onclick=()=>lock(requestStamp);

  $('rewardRegister').onsubmit=e=>{
    e.preventDefault();
    lock(async()=>{
      const phone=$('rewardPhone').value.trim();
      const name=$('rewardName').value.trim();

      if(!/^[6-9][0-9]{9}$/.test(phone)||!name)
        throw Error('Enter name and valid mobile number.');

      let k=storageGet();
      if(!valid(k))k=random();
      storageSet(k);

      const data=await rpc('sp_reward_register',{
        p_phone:phone,
        p_name:name,
        p_key:k
      });

      if(!data)throw Error('Registration did not complete.');

      key=k;
      card=data;
      storageSet(k);
      render();
      $('rewardRegister').reset();
      try{await requestStamp()}catch(e){say('Card created. Request not sent: '+e.message+'. Use Request a stamp to retry.');}
    });
  };

  $('rewardRestore').onsubmit=e=>{
    e.preventDefault();
    lock(async()=>{
      const k=$('rewardRestoreCode').value.trim().toLowerCase();
      if(!valid(k))throw Error('Enter your 64-character access code.');
      await load(k);
      $('rewardRestore').reset();
    });
  };

  $('rewardRefresh').onclick=()=>lock(()=>load(key));

  $('rewardSignOut').onclick=()=>{
    if(confirm('Have you saved your private access code?')){
      key='';
      card=null;
      storageSet('');
      render();
      say('Card closed.');
    }
  };

  $('rewardCopyCode').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(key);
      say('Private access code copied. Keep it safe.');
    }catch{
      say('Copy your private access code manually.');
    }
  };

  window.addEventListener('hashchange',()=>{
    if(location.hash==='#loyalty'&&card&&!busy)
      lock(()=>load(key));
  });

  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&card&&!busy)
      lock(()=>load(key));
  });

  render();
  const old=storageGet();

  if(!client)say('Rewards connection unavailable.');
  else if(valid(old))lock(()=>load(old));
})();
