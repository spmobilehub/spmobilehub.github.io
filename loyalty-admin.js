(()=>{
  'use strict';

  const $=id=>document.getElementById(id);
  const say=t=>$('rewardAdminStatus').textContent=t;
  let card=null,busy=false,pending=null;

  const random=()=>Array.from(
    crypto.getRandomValues(new Uint8Array(32)),
    v=>v.toString(16).padStart(2,'0')
  ).join('');

  async function rpc(name,params){
    if(!owner||!db)
      throw Error('Please sign in as the store owner.');

    const {data,error}=await db.rpc(name,params);

    if(error)throw Error(error.message);
    return data;
  }

  function clearRecovery(){
    $('rewardRecovery').hidden=true;
    $('rewardRecoveryCode').value='';
  }

  function render(){
    $('rewardAdminResult').hidden=!card;

    if(!card){
      $('rewardAdminName').textContent='';
      $('rewardAdminBalance').textContent='';
      $('rewardHistory').replaceChildren();
      return;
    }

    $('rewardAdminName').textContent=
      card.name+' · '+card.phone+' · '+
      card.card_id.slice(0,8).toUpperCase();

    $('rewardAdminBalance').textContent=
      card.stamps+' available stamps · '+
      Math.floor(card.stamps/4)+' rewards ready · '+
      card.earned+' total earned · '+
      card.redeemed+' redeemed';

    $('rewardRedeem').disabled=busy||card.stamps<4;

    const out=$('rewardHistory');
    out.replaceChildren();

    (card.events||[]).forEach(v=>{
      const li=document.createElement('li');
      li.textContent=({
        stamp:'Stamp issued',
        redeem:'FREE glass redeemed',
        reset:'Access code reset'
      }[v.operation]||v.operation)+
      (v.receipt?' · '+v.receipt:'')+
      ' · '+new Date(v.created_at).toLocaleString(
        'en-IN',{timeZone:'Asia/Kolkata'}
      );
      out.append(li);
    });

    if(!out.children.length){
      const li=document.createElement('li');
      li.textContent='No activity yet.';
      out.append(li);
    }
  }

  async function find(phone){
    const data=await rpc('sp_reward_owner_find',{
      p_phone:phone
    });

    card=data;
    render();

    if(!data)say('No card found. Ask customer to register.');
    return data;
  }

  async function lock(fn){
    if(busy)return;
    busy=true;

    ['rewardFindButton','rewardAddStamp',
     'rewardRedeem','rewardReset'].forEach(
      id=>$(id).disabled=true
    );

    try{await fn()}
    catch(e){say(e.message||'Could not complete action.')}
    finally{
      busy=false;

      ['rewardFindButton','rewardAddStamp',
       'rewardReset'].forEach(
        id=>$(id).disabled=false
      );

      render();
    }
  }

  $('rewardAdminFind').onsubmit=e=>{
    e.preventDefault();

    lock(async()=>{
      const ph=$('rewardAdminPhone').value.trim();

      if(pending){
        if(!confirm(
          'Previous action may have completed. Check its history. Continue?'
        ))return;
        pending=null;
      }

      card=null;
      clearRecovery();
      render();

      if(await find(ph))
        say('Card found. Verify customer before issuing stamps.');
    });
  };

  async function action(operation,receipt=''){

    if(!card)throw Error('Find a customer card first.');

    if(pending&&(
      pending.operation!==operation||
      pending.card!==card.card_id||
      pending.receipt!==receipt
    )){
      throw Error('Check previous action history before continuing.');
    }

    if(!pending){

      const message=operation==='stamp'
        ?'Confirm paid bill and add one stamp?'
        :operation==='redeem'
        ?'Confirm FREE tempered glass redemption?'
        :'Verify customer identity and reset access code?';

      if(!confirm(message))return;

      pending={
        operation,
        card:card.card_id,
        receipt,
        event:crypto.randomUUID(),
        key:operation==='reset'?random():null
      };
    }

    const p=pending;
    const phone=card.phone;

    const data=await rpc('sp_reward_owner_action',{
      p_card:p.card,
      p_event:p.event,
      p_operation:p.operation,
      p_receipt:p.receipt||null,
      p_new_key:p.key
    });

    if(!data)throw Error('Could not confirm action. Retry same action.');

    pending=null;
    card={...card,...data};
    render();

    if(operation==='reset'){
      $('rewardRecovery').hidden=false;
      $('rewardRecoveryCode').value=p.key;
    }else if(operation==='stamp'){
      $('rewardReceipt').value='';
    }

    const msg=operation==='stamp'
      ?'One stamp added.'
      :operation==='redeem'
      ?'Reward redeemed. Four stamps used.'
      :'Access code reset. Share privately.';

    say(msg);

    try{
      await find(phone);
      say(msg);
    }catch{
      say(msg+' Refresh to see activity.');
    }
  }

  $('rewardStampForm').onsubmit=e=>{
    e.preventDefault();
    lock(()=>action(
      'stamp',$('rewardReceipt').value.trim()
    ));
  };

  $('rewardRedeem').onclick=()=>lock(
    ()=>action('redeem')
  );

  $('rewardReset').onclick=()=>lock(
    ()=>action('reset')
  );

  $('rewardRecoveryCopy').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(
        $('rewardRecoveryCode').value
      );
      say('Replacement code copied. Share privately.');
    }catch{
      $('rewardRecoveryCode').select();
      say('Copy the code manually.');
    }
  };

  const dashboard=$('dashboard');

  new MutationObserver(()=>{
    if(dashboard.hidden){
      card=null;
      pending=null;
      clearRecovery();
      $('rewardAdminPhone').value='';
      $('rewardReceipt').value='';
      say('Search by registered mobile number.');
      render();
    }
  }).observe(dashboard,{
    attributes:true,
    attributeFilter:['hidden']
  });

})();
