#!/usr/bin/env python3
# Prints the JSON that sign.sh passes to web-ext (--amo-metadata), built from
# store/listing.md and store/reviewer-notes.md so the text lives in one place.
# Fields: https://addons-server.readthedocs.io/en/latest/topics/api/addons.html
import json, os, re

here = os.path.dirname(os.path.abspath(__file__))
listing = open(os.path.join(here, 'listing.md'), encoding='utf-8').read()
notes = open(os.path.join(here, 'reviewer-notes.md'), encoding='utf-8').read()

def section(title):
    m = re.search(r'^## ' + re.escape(title) + r'[^\n]*\n(.*?)(?=^## |\Z)', listing, re.S | re.M)
    if not m:
        raise SystemExit(f'listing.md has no "## {title}" section')
    return m.group(1).strip()

# Only the short notes are sent: AMO allows 3000 characters, and its firewall rejects
# text with slash-star or star-slash (read as SQL comments).
m = re.search(r'^## Short notes[^\n]*\n(.*?)(?=^## )', notes, re.S | re.M)
if not m:
    raise SystemExit('reviewer-notes.md has no "## Short notes" section')
approval_notes = m.group(1).strip()
if len(approval_notes) > 3000:
    raise SystemExit(f'Short reviewer notes are {len(approval_notes)} characters; AMO takes 3000 at most')
if '/*' in approval_notes or '*/' in approval_notes:
    raise SystemExit('Short reviewer notes contain slash-star or star-slash, which AMO\'s firewall rejects')

# The API takes no Arabic locale ("ar" is refused), so the listing is en-US only:
# the English summary (250 characters at most), and one description with the
# English text followed by the Arabic one.
print(json.dumps({
    'summary': {'en-US': section('Summary (English')},
    'description': {'en-US': section('Description (English') + '\n\n' + '—' * 10 + '\n\n' + section('Description (Arabic')},
    'categories': ['photos-music-videos'],
    'tags': ['music', 'mp3', 'youtube', 'privacy', 'streaming'],  # from AMO's fixed list
    'version': {
        'license': 'MIT',
        'approval_notes': approval_notes,
    },
}, ensure_ascii=False, indent=2))
