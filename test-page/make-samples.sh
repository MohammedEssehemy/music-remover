#!/usr/bin/env bash
# Makes sample.mp3 and sample.webm: a synthetic narrator (espeak-ng, run in Docker)
# reading narration.txt over music generated here with ffmpeg. Nothing recorded or
# copied, so the files are ours and under the add-on's MIT license.
# Needs: docker, ffmpeg (with libvpx and libopus), lame.
set -euo pipefail
cd "$(dirname "$0")"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cp narration.txt "$TMP/"
docker run --rm -v "$TMP":/s debian:bookworm-slim sh -c \
  'apt-get update -qq && apt-get install -y -qq espeak-ng >/dev/null && espeak-ng -v en-us -s 150 -p 45 -f /s/narration.txt -w /s/voice.wav'

# Music: a C-Am-F-G pad, an arpeggio and a kick drum.
C='if(lt(mod(t,8),2),X1,if(lt(mod(t,8),4),X2,if(lt(mod(t,8),6),X3,X4)))'
ch() { echo "$C" | sed "s/X1/$1/;s/X2/$2/;s/X3/$3/;s/X4/$4/"; }
R=$(ch 261.63 220 174.61 196); T=$(ch 329.63 261.63 220 246.94); F=$(ch 392 329.63 261.63 293.66)
PAD="0.08*(sin(2*PI*($R)*t)+sin(2*PI*($T)*t)+sin(2*PI*($F)*t))*(0.7+0.3*sin(2*PI*0.5*t))"
ARP="0.12*sin(2*PI*2*(if(lt(mod(floor(t*4),3),1),$R,if(lt(mod(floor(t*4),3),2),$T,$F)))*t)*exp(-6*mod(t,0.25))"
KICK="0.35*sin(2*PI*(50+80*exp(-30*mod(t,0.5)))*mod(t,0.5))*exp(-12*mod(t,0.5))"
ffmpeg -v error -y -f lavfi -i "aevalsrc='$PAD+$ARP+$KICK':s=44100:d=30" "$TMP/music.wav"
ffmpeg -v error -y -i "$TMP/music.wav" -i "$TMP/voice.wav" -filter_complex \
  "[1]adelay=1500,apad,volume=1.6[v];[0]afade=t=in:d=1,afade=t=out:st=28:d=2[m];[m][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.9[a]" \
  -map "[a]" -ac 2 -ar 44100 "$TMP/mix.wav"
lame --quiet -b 96 --tt "Music Remover test" --ta "Music Remover (generated)" "$TMP/mix.wav" sample.mp3
ffmpeg -v error -y -f lavfi -i "testsrc2=s=480x270:r=15:d=30" -i "$TMP/mix.wav" \
  -c:v libvpx-vp9 -b:v 120k -c:a libopus -b:a 96k -shortest sample.webm
ls -la sample.mp3 sample.webm
