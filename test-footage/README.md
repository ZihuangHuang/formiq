# Real-video test clips (not committed, never deployed)

Public-domain U.S. Marine Corps demonstration videos from DVIDS, used only to exercise the
real decode → MediaPipe → engine path. Video files are git-ignored. To fetch them:

```bash
cd test-footage
curl -O https://d34w7g4gy10iej.cloudfront.net/video/1709/DOD_104808637/DOD_104808637-1024x576-1769k.mp4
curl -O https://d34w7g4gy10iej.cloudfront.net/video/1709/DOD_104816910/DOD_104816910-1024x576-1769k.mp4
curl -O https://d34w7g4gy10iej.cloudfront.net/video/1303/DOD_100759035/DOD_100759035-720x406-800k.mp4
curl -O https://d34w7g4gy10iej.cloudfront.net/video/1811/DOD_106194302/DOD_106194302-1024x576-1769k.mp4
shasum -a 256 *.mp4   # compare with annotations.json
```

Then with `npm run dev` running: `node scripts/eval-real.mjs`.
Annotations (`annotations.json`) were made by eye from timestamped contact sheets.
