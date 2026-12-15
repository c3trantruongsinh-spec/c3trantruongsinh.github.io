import json
from pathlib import Path
A = "auth != null && root.child('platformAdmins').child(auth.uid).val() === true"
ROLE = "root.child('roleByUser').child(auth.uid).child($cid)"
NAME = ROLE+".child('name').val()"
ACTIVE = "root.child('classInfo').child($cid).child('active').val() === true"
T = f"auth != null && {ACTIVE} && {ROLE}.child('role').val() === 'teacher'"
S = f"auth != null && {ACTIVE} && {ROLE}.child('role').val() === 'student'"
MEMBER = f"(({T}) || ({S}))"
UNIT = "root.child('units').child($cid).child($unit)"
IS_ASSIGN = UNIT+".child('kind').val() === 'assignment'"
NOW = "newData.val() === now"
Q = "newData.isString()"
def text(lo,hi): return f"{Q} && newData.val().length >= {lo} && newData.val().length <= {hi}"
def fields(schema,read=None,write=None,validate=None):
    o = {"$other":{".validate":False}}
    if read is not None:o[".read"]=read
    if write is not None:o[".write"]=write
    o[".validate"] = "newData.hasChildren("+json.dumps(list(schema),separators=(',',':'))+")"
    if validate:o[".validate"]+=" && ("+validate+")"
    for k,v in schema.items():o[k]={".validate":v}
    return o
LINK = r"newData.isString() && newData.val().length <= 420 && (newData.val() === '' || newData.val().matches(/^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9_/?&=%.#~+:-]+$/))"
ID = "/^[A-Za-z0-9_-]{1,64}$/"
ALLOWED_UID = "/^[A-Za-z0-9_-]{1,128}$/"
R={
 ".read":False,".write":False,
 "platformAdmins":{"$uid":{".read":"auth != null && auth.uid === $uid"}},
 "roleByUser":{".read":A,"$uid":{".read":"auth != null && auth.uid === $uid","$cid":fields({"role":"newData.val() === 'teacher' || newData.val() === 'student'","name":text(1,100)},write=f"{A} && $uid.matches({ALLOWED_UID}) && $cid.matches({ID}) && root.child('classInfo').child($cid).exists()")}},
 "classInfo":{".read":A,"$cid":fields({"name":text(1,80),"year":f"{Q} && newData.val().matches(/^[0-9]{{4}}-[0-9]{{4}}$/)","active":"newData.isBoolean()"},read=f"({A}) || ({MEMBER})",write=f"{A} && $cid.matches({ID}) && newData.exists()")},
 "units":{"$cid":{".read":MEMBER,".indexOn":["createdAt"],"$unit":fields({"title":text(1,140),"body":text(1,8000),"link":LINK,"kind":"newData.val() === 'lesson' || newData.val() === 'assignment'","by":"newData.val() === auth.uid","createdAt":NOW,"deadline":"newData.isNumber() && (newData.val() === 0 || (newData.val() > now && newData.val() < now + 31536000000))"},write=f"{T} && !data.exists() && newData.exists() && $unit.matches({ID})",validate="newData.child('kind').val() === 'assignment' || newData.child('deadline').val() === 0")}},
 "discussion":{"$cid":{"$unit":{".read":f"{MEMBER} && {UNIT}.exists()",".indexOn":["at"],"$post":fields({"by":"newData.val() === auth.uid","name":f"newData.val() === {NAME}","text":text(1,1500),"at":NOW},write=f"{MEMBER} && {UNIT}.exists() && !data.exists() && newData.exists() && $post.matches({ID})")}}},
 "submissions":{"$cid":{"$unit":{".read":T,"$uid":fields({"name":f"newData.val() === {NAME}","text":text(0,12000),"link":LINK,"at":NOW,"receipt":f"{Q} && newData.val().matches(/^[0-9A-F]{{16}}$/)"},read=f"({S}) && auth.uid === $uid",write=f"({S}) && auth.uid === $uid && ({IS_ASSIGN}) && ({UNIT}.child('deadline').val() === 0 || now <= {UNIT}.child('deadline').val()) && !data.exists() && newData.exists()",validate="newData.child('text').val().length > 0 || newData.child('link').val().length > 0")}}},
 "reviews":{"$cid":{"$unit":{".read":T,"$uid":fields({"score":"newData.isNumber() && newData.val() >= 0 && newData.val() <= 10","note":text(1,1500),"by":"newData.val() === auth.uid","at":NOW},read=f"({S}) && auth.uid === $uid",write=f"({T}) && root.child('submissions').child($cid).child($unit).child($uid).exists() && newData.exists()")}}}
}
# V3: additive paths; existing auth, course access and answer privacy are unchanged.
R["lmsV3"]={".read":"auth != null",".write":False}
ENABLED="root.child('lmsV3').val() === true"
unit=R["units"]["$cid"]["$unit"]
same=lambda k:f"newData.child('{k}').val() === data.child('{k}').val()"
edit=" && ".join([ENABLED,"data.child('kind').val() === 'lesson'","data.child('by').val() === auth.uid",
    "data.child('body').val().beginsWith('WEBTTS-LMS:1')","newData.child('body').val().beginsWith('WEBTTS-LMS:1')",
    *[same(k) for k in ("kind","by","createdAt","deadline","link")]])
unit[".write"]=f"{T} && newData.exists() && $unit.matches({ID}) && (!data.exists() || ({edit}))"
unit["createdAt"][".validate"]=f"(!data.exists() && {NOW}) || (data.exists() && newData.val() === data.val())"
R["classRosterV3"]={"$cid":{".read":f"{ENABLED} && (({A}) || ({T}))",
 "$uid":fields({"role":"newData.val() === 'teacher' || newData.val() === 'student'","name":text(1,100)},
 write=f"{ENABLED} && {A} && $uid.matches({ALLOWED_UID}) && $cid.matches({ID}) && root.child('classInfo').child($cid).exists()")}}
part="root.child('partPostsV3').child($cid).child($unit).child($part)"
visible=f"{ENABLED} && {MEMBER} && {UNIT}.child('kind').val() === 'lesson' && $part.matches(/^p([0-9]|1[01])$/)"
R["partPostsV3"]={"$cid":{"$unit":{"$part":{
 ".read":visible,".indexOn":["at"],
 "$post":fields({"by":"newData.val() === auth.uid","name":f"newData.val() === {NAME}","text":text(0,1500),"link":LINK,"at":NOW,
  "replyTo":f"{Q} && (newData.val() === '' || (newData.val().matches({ID}) && {part}.child(newData.val()).exists() && {part}.child(newData.val()).child('replyTo').val() === ''))"},
 write=f"{visible} && !data.exists() && newData.exists() && $post.matches({ID})",
 validate="newData.child('text').val().length > 0 || newData.child('link').val().length > 0")
}}}}
R["partPinsV3"]={"$cid":{"$unit":{"$part":{
 ".read":visible,
 "$post":{".write":f"{visible} && ({T}) && $post.matches({ID}) && {part}.child($post).child('replyTo').val() === ''",
          ".validate":"newData.val() === true"}
}}}}
# Discussion media: optional raster only; existing membership/read/write guards stay intact.
IMAGE = r"newData.isString() && newData.val().length <= 65536 && newData.val().matches(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+\/]+={0,2}$/)"
general=R["discussion"]["$cid"]["$unit"]["$post"]
general["text"][".validate"]=text(0,1500)
general[".validate"]+=" && (newData.child('text').val().length > 0 || newData.child('link').exists() || newData.child('image').exists())"
general["link"]={".validate":LINK+" && newData.val().length > 0"}
general["image"]={".validate":IMAGE}
partpost=R["partPostsV3"]["$cid"]["$unit"]["$part"]["$post"]
partpost["image"]={".validate":IMAGE}
partpost[".validate"]=partpost[".validate"].replace("newData.child('link').val().length > 0)", "newData.child('link').val().length > 0 || newData.child('image').exists())")
Path(__file__).with_name('database.rules.json').write_text(json.dumps({'rules':R},indent=2,ensure_ascii=False)+'\n')
