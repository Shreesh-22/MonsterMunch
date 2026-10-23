#!/usr/bin/env python3
"""Mint a write-only preparation link. Server signing key is read from the environment, never printed.
Use only on supervised research computers after the team confirms public-name-display permission.
The output file contains a bearer permission; keep it private. Does not change Supabase or gameplay.
"""
import argparse,base64,hashlib,hmac,json,os,pathlib,time,uuid
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output',required=True,help='New private text file outside the repository')
args=parser.parse_args()
secret=os.environ.get('MMC_LEADERBOARD_DISPLAY_KEY','')
if len(secret)<32:parser.error('MMC_LEADERBOARD_DISPLAY_KEY must be set securely in the operator environment')
out=pathlib.Path(args.output).expanduser().resolve()
repo=pathlib.Path(__file__).resolve().parents[2]
if out.is_relative_to(repo):parser.error('Output must be outside the Git repository')
payload={'id':str(uuid.uuid4()),'scope':'leaderboard-public-name-v1','notBefore':int(time.time()*1000)}
encoded=base64.urlsafe_b64encode(json.dumps(payload,separators=(',',':')).encode()).decode().rstrip('=')
token=encoded+'.'+hmac.new(secret.encode(),encoded.encode(),hashlib.sha256).hexdigest()
link='https://monster-munch-six.vercel.app/#leaderboard-display='+token
text='PRIVATE — open this link ONCE in each supervised game browser, before any new adventure.\nKeep this file out of shared folders/Git and do not send it to students or public visitors.\nThe team confirms each student’s participation and public-name-display permission in person.\nThe link installs only write-only, prospective leaderboard display permission, not private-data access.\nHistorical sessions remain pseudonymized. Afterwards use the normal game URL.\n\n'+link+'\n'
fd=os.open(out,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,'w') as f:f.write(text)
print('Private preparation link saved. No credential or link printed.')
