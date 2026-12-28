"""SP Mobile Hub: public Flash Sale -> Instagram Story.
Dry-run is the default. No store data is modified. Never log access tokens.
"""
import os, json, base64, hashlib, io, re, math, time, urllib.request, urllib.error, urllib.parse
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from PIL import Image, ImageDraw, ImageFont, ImageOps

STORE = "https://spmobilehub.github.io/"
API = "https://spmobilehub-github-io.kingofgajula.workers.dev"
IG_ID = "17841475577207075"
GRAPH = "https://graph.facebook.com/v27.0"
REPO = "spmobilehub/spmobilehub.github.io"
STATE_REF = "flash-instagram-story-state"
GH_API = "https://api.github.com/repos/" + REPO
PHOTO_HOSTS = {"spmobilehub.github.io", "spmobilehub-github-io.kingofgajula.workers.dev"}

def call(url, *, method="GET", body=None, token=None, binary=False, missing=False):
    headers = {"User-Agent": "SP-Mobile-Hub-Flash-Stories/1.0", "Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, method=method, headers=headers,
                                     data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(request, timeout=30) as resp:
            if binary:
                data = resp.read(20 * 1024 * 1024 + 1)
                if len(data) > 20 * 1024 * 1024:
                    raise RuntimeError("Image larger than safety limit")
                return data
            return json.load(resp)
    except urllib.error.HTTPError as exc:
        if missing and exc.code == 404:
            return None
        # Do not print response bodies or URLs with credentials.
        raise RuntimeError(f"{urllib.parse.urlsplit(url).hostname} HTTP {exc.code}") from None

def query(table, fields, filters=()):
    response = call(API + "/api/d1-store", method="POST",
                    body={"table":table,"op":"select","columns":fields,"filters":list(filters),"owner":False})
    if response.get("error") or not isinstance(response.get("data"), list):
        raise RuntimeError("Public store query failed: "+table)
    return response["data"]

def timestamp(value):
    return datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone(timezone.utc)

def money(value):
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

def offers(products, deals, now):
    index = {str(p["id"]):p for p in products}
    for d in deals:
        try:
            p = index[str(d["product_id"])]
            if not d["enabled"] or not p["in_stock"] or not timestamp(d["starts_at"]) <= now < timestamp(d["ends_at"]):
                continue
            regular = money(p["price"])
            percent = int(d["percent_off"])
            if not 1 <= percent <= 99:
                continue
            price = money(d["fixed_price"]) if d.get("fixed_price") is not None else money(regular * (100-percent)/100)
            if not 0 < price <= regular or (d.get("fixed_price") is None and price >= regular):
                continue
            if not re.fullmatch(r"[0-9a-fA-F-]{36}", str(p["id"])):
                continue
            key = hashlib.sha256(json.dumps([p["id"],d["starts_at"],d["ends_at"],str(price)], separators=(",",":")).encode()).hexdigest()[:32]
            yield key, p, d, price
        except (KeyError, ValueError, TypeError, ArithmeticError):
            continue

def photo_url(p):
    url = p.get("photo") or "./product-images/" + urllib.parse.quote(str(p.get("photo_path") or ""),safe="") + ".webp"
    url = urllib.parse.urljoin(API if url.startswith("/api/images/") else STORE, url)
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in PHOTO_HOSTS:
        raise RuntimeError("Product photo is not hosted on the approved store")
    return url

def story(p,d,price):
    Image.MAX_IMAGE_PIXELS = 40_000_000
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(call(photo_url(p), binary=True)))).convert("RGB")
    image.thumbnail((900,820), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB",(1080,1920),"#071b36")
    draw = ImageDraw.Draw(canvas)
    bold = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    regular = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    def center(y, text, size, color, font=bold):
        face = ImageFont.truetype(font,size)
        while draw.textlength(text,font=face)>950 and size>22:
            size-=2
            face=ImageFont.truetype(font,size)
        draw.text((540,y),text,font=face,anchor="mt",fill=color)
    center(190,"SP MOBILE HUB STORE",48,"#ffffff")
    center(290,"FLASH SALE",100,"#ffc533")
    draw.rounded_rectangle((64,440,1016,1290),radius=42,fill="white")
    canvas.paste(image,((1080-image.width)//2,865-image.height//2))
    center(1350,str(p["name"])[:100],52,"white")
    center(1438,"₹"+format(price,".2f").rstrip("0").rstrip("."),100,"#ffc533")
    center(1565,"Shop via link in bio",54,"white")
    center(1640,"spmobilehub.github.io",42,"#a7d7ff",regular)
    center(1710,"Gandhi Chowk • Rajanna Sircilla",36,"#ffffff",regular)
    out = io.BytesIO()
    canvas.save(out,format="JPEG",quality=89,optimize=True)
    return out.getvalue()

def gh(path,method="GET",body=None,missing=False):
    return call(GH_API+path,method=method,body=body,token=os.environ["GH_TOKEN"],missing=missing)

def read_state(key):
    item=gh("/contents/receipts/"+key+".json?ref="+STATE_REF,missing=True)
    return (json.loads(base64.b64decode(item["content"])),item["sha"]) if item else ({},None)

def put(path,data,sha=None):
    body={"message":"Update Instagram story state","branch":STATE_REF,"content":base64.b64encode(data).decode()}
    if sha: body["sha"]=sha
    return gh("/contents/"+path,method="PUT",body=body)

def set_state(key,state,sha=None):
    return put("receipts/"+key+".json",json.dumps(state).encode(),sha)["content"]["sha"]

def graph(path,method="GET",body=None):
    return call(GRAPH+"/"+path,method=method,body=body,token=os.environ["INSTAGRAM_STORY_ACCESS_TOKEN"])

def publish(key,p,d,price):
    state,sha=read_state(key)
    if state.get("published"): return False
    container=state.get("container")
    if not container:
        path="stories/"+key+".jpg"
        existing=gh("/contents/"+path+"?ref="+STATE_REF,missing=True)
        if not existing: put(path,story(p,d,price))
        url="https://raw.githubusercontent.com/"+REPO+"/"+STATE_REF+"/"+path
        # Verify hosted media is reachable before making a container.
        call(url,binary=True)
        container=str(graph(IG_ID+"/media",method="POST",body={"media_type":"STORIES","image_url":url})["id"])
        # Persist container before publishing; a retry reuses the same container.
        state={"container":container,"published":False}
        sha=set_state(key,state,sha)
    status=graph(container+"?fields=status_code").get("status_code")
    if status == "PUBLISHED":
        state["published"]=True; set_state(key,state,sha); return True
    if status in {"EXPIRED","ERROR"}:
        raise RuntimeError("Container failed or expired; manual investigation required")
    if status != "FINISHED":
        print("Container not ready; next scheduled run will recheck.")
        return False
    result=graph(IG_ID+"/media_publish",method="POST",body={"creation_id":container})
    if not result.get("id"): raise RuntimeError("No publication ID returned")
    state.update(published=True,media_id=str(result["id"]))
    set_state(key,state,sha)
    return True

def main():
    live=os.environ.get("PUBLISH_STORIES")=="true"
    products=query("products","*")
    deals=query("sp_flash_sales","product_id,enabled,percent_off,fixed_price,starts_at,ends_at",[{"op":"eq","key":"enabled","value":True}])
    active=list(offers(products,deals,datetime.now(timezone.utc)))
    print(f"Active eligible flash offers: {len(active)}")
    if os.environ.get("INSTAGRAM_STORY_ACCESS_TOKEN"):
        account=graph(IG_ID+"?fields=id,username")
        if str(account.get("id"))!=IG_ID or account.get("username")!="spmobilehub.store":
            raise RuntimeError("Connected Instagram account does not match approved shop")
        print("Verified Instagram shop identity")
    if not live:
        for _,p,d,price in active[:3]:
            story(p,d,price)
        print("Dry run complete. No posts published.")
        return
    if not os.environ.get("INSTAGRAM_STORY_ACCESS_TOKEN"):
        raise RuntimeError("Instagram story secret is missing")
    for key,p,d,price in active[:10]:
        if timestamp(d["ends_at"])<=datetime.now(timezone.utc): continue
        if publish(key,p,d,price): print("Story published successfully")

if __name__=="__main__":
    main()
