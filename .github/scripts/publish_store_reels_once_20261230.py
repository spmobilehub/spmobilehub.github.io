"""One-time owner-authorized Instagram Reel publication for SP Mobile Hub Store."""
import os, json, urllib.request, urllib.error, urllib.parse, time, sys, re
IG_ID="17841475577207075"
GRAPH="https://graph.facebook.com/v27.0/"
STORE="https://spmobilehub.github.io/"
JOBS=[["sp-store-promo-16x9.mp4","🔥 SP Mobile Hub Storeకి స్వాగతం!\nమొబైల్ యాక్సెసరీస్, రిపేర్ సర్వీసెస్ & ఆన్‌లైన్ షాపింగ్ ఒకే చోట.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-repair-promo-16x9.mp4","🛠️ మీ ఫోన్‌కు రిపేర్ కావాలా?\nDisplay, Battery, Charging & Chip-level Repair కోసం మీ మొబైల్ మోడల్‌తో సంప్రదించండి.\nIllustrative promotional visuals.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-display-before-after-16x9.mp4","📱 Screen damage? Display repair ముందు-తర్వాత ఎలా ఉండొచ్చో చూడండి.\nఇది illustrative demo మాత్రమే, నిజమైన కస్టమర్ రిపేర్ కాదు. మోడల్ ప్రకారం ధర అడగండి.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-accessories-99-16x9.mp4","✨ Mobile accessories ₹99 నుంచి ప్రారంభం!\nCovers, tempered glass, cables, chargers & మరిన్ని. ధరలు మోడల్, స్టాక్ ఆధారంగా ఉంటాయి.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-repair-booking-guide-16x9.mp4","📲 ఇంటి నుంచే Mobile Repair Booking ఎలా చేయాలి?\nమొబైల్ మోడల్, సమస్య, వివరాలు ఎంటర్ చేసి రిక్వెస్ట్ పంపండి. ఈ వీడియో డెమో గైడ్.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-repair-trust-16x9.mp4","✅ ఫోన్ రిపేర్ ఇచ్చే ముందు మూడు విషయాలు తెలుసుకోండి: అంచనా ధర, సమయం, పార్ట్ క్వాలిటీ/వారంటీ.\nరిపేర్ వివరాల కోసం మమ్మల్ని సంప్రదించండి.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-phone-protection-16x9.mp4","🛡️ మీ ఫోన్‌కి Screen Protection & Cover ఎందుకు అవసరం?\nమోడల్‌కి సరిపోయే గ్లాస్, కవర్ కోసం మా స్టోర్‌లో చూడండి.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"],["sp-charging-guide-16x9.mp4","⚡ ఫోన్ ఛార్జింగ్ అవ్వట్లేదా?\nముందుగా సేఫ్‌గా కేబుల్, అడాప్టర్ చెక్ చేయండి. పోర్ట్‌లో ఏదీ గుచ్చవద్దు. సమస్య కొనసాగితే రిపేర్ కోసం సంప్రదించండి.\n\n📍 Gandhi Chowk Road, Rajanna Sircilla\n📞 97055 08587\n🌐 https://spmobilehub.github.io/\n#SPMobileHubStore #Sircilla #MobileRepair #MobileAccessories"]]
class GraphError(Exception):
    def __init__(self, http, code=None, subcode=None):
        self.http=http; self.code=code; self.subcode=subcode
        super().__init__(f"Meta HTTP {http}; code={code}; subcode={subcode}")
def graph(path,body=None):
    token=os.environ.get("INSTAGRAM_STORY_ACCESS_TOKEN")
    if not token: raise RuntimeError("Instagram connection secret missing")
    req=urllib.request.Request(GRAPH+path, headers={"Authorization":"Bearer "+token,"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"}, data=urllib.parse.urlencode(body).encode() if body is not None else None, method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=45) as resp: return json.load(resp)
    except urllib.error.HTTPError as exc:
        try:
            e=json.loads(exc.read(100000)).get("error",{})
            code=e.get("code");subcode=e.get("error_subcode")
        except Exception: code=subcode=None
        raise GraphError(exc.code,code,subcode) from None
    except (TimeoutError, urllib.error.URLError):
        raise RuntimeError("Meta network request did not finish; no automatic retry") from None
def verify_account():
    a=graph(IG_ID+"?fields=id,username,website")
    if str(a.get("id"))!=IG_ID or a.get("username")!="spmobilehub.store":
        raise RuntimeError("Wrong Instagram account; no posts sent")
    bio_link=str(a.get("website","")).rstrip("/")
    print("Account verified: @spmobilehub.store; bio store link="+str(bio_link==STORE.rstrip("/")),flush=True)
    return bio_link==STORE.rstrip("/")
def recent():
    return graph(IG_ID+"/media?fields=id,caption,permalink,media_product_type&limit=100").get("data",[])
def matching(caption):
    return next((x for x in recent() if x.get("caption","").strip()==caption.strip()),None)
def record(filename, media):
    if not media.get("id"):raise RuntimeError("Missing media ID")
    print("PUBLISHED "+filename+" "+str(media.get("id"))+" "+str(media.get("permalink","")),flush=True)
def publish_one(filename,caption):
    old=matching(caption)
    if old:
        record(filename,old);return
    # Directly use the exact already-published MP4 from the owner's own store.
    container=graph(IG_ID+"/media", {"media_type":"REELS","video_url":STORE+"media/"+filename,"caption":caption,"share_to_feed":"true"})
    cid=str(container.get("id",""))
    if not re.fullmatch(r"[0-9]+",cid):raise RuntimeError("Container not created")
    print("CREATED "+filename,flush=True)
    for _ in range(30):
        stat=graph(cid+"?fields=status_code").get("status_code","")
        if stat=="FINISHED":break
        if stat in ("ERROR","EXPIRED"):raise RuntimeError("Container "+stat)
        if stat=="PUBLISHED":
            old=matching(caption)
            if old:record(filename,old);return
            raise RuntimeError("Already published container; could not confirm media")
        time.sleep(8)
    else:raise RuntimeError("Container processing timeout; not published by this job")
    try:
        result=graph(IG_ID+"/media_publish",{"creation_id":cid})
    except Exception:
        # Do not resubmit a publish request if the outcome was ambiguous.
        old=matching(caption)
        if old:record(filename,old);return
        raise
    mid=str(result.get("id",""))
    if not re.fullmatch(r"[0-9]+",mid):raise RuntimeError("Missing publish receipt")
    # The publish result is authoritative; permalink is fetched separately.
    try: media=graph(mid+"?fields=id,permalink,media_product_type")
    except Exception: media={"id":mid}
    record(filename,media)
def main():
    has_bio=verify_account()
    try:
        limit=graph(IG_ID+"/content_publishing_limit?fields=quota_usage,config")
        print("Meta publishing quota check completed",flush=True)
        for d in limit.get("data",[]):
            conf=d.get("config",{}); q=conf.get("quota_total"); used=d.get("quota_usage")
            if isinstance(q,int) and isinstance(used,int) and q-used<8:
                raise RuntimeError("Instagram publishing quota is insufficient for eight reels")
    except GraphError as e:
        if e.code in (190,10,200,80002,4,17,32,613):raise
        print("Meta quota endpoint not available; publish endpoints enforce quota",flush=True)
    count=0
    for filename,caption in JOBS:
        if has_bio:caption=caption.replace("🌐 https://spmobilehub.github.io/","🌐 Shop via link in bio: https://spmobilehub.github.io/")
        try:
            publish_one(filename,caption);count+=1
        except Exception as exc:
            print("STOP "+filename+" "+type(exc).__name__+": "+str(exc),flush=True)
            print(f"SUMMARY {count}/8 verified; remaining videos not submitted",flush=True)
            return 1
    print("SUMMARY 8/8 verified",flush=True)
    return 0
if __name__=="__main__":
    sys.exit(main())
