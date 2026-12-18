RANDOMEETBD — RENDER DEPLOY PACKAGE

This package is structured for deployment as one Node.js web service.
The frontend is served from /public and Socket.IO uses the same server URL.

DEPLOY STEPS
1. Extract this ZIP.
2. Upload the extracted folder contents to a new GitHub repository.
   Keep this exact structure:
     server.js
     package.json
     public/index.html
3. Sign in to Render and choose New > Web Service.
4. Connect the GitHub repository.
5. Set:
     Runtime / Language: Node
     Build Command: npm install
     Start Command: npm start
6. For initial testing, choose Free. Click Deploy.
7. When deployment finishes, open the assigned https://....onrender.com URL.
8. In Blogger, use the clean frontend HTML only if you want Blogger as the public-facing site.
   For easiest first test, use the Render URL directly; this full package already serves the website.

FREE HOSTING NOTE
Render free web services sleep after 15 minutes without inbound traffic.
The first request after sleep may take about a minute to wake up.
This is suitable for testing, not dependable production chat.

IMPORTANT
- You must create/authorize your own GitHub and Render accounts.
- Do not send passwords, OTPs, or recovery codes to anyone.
- Before a public launch, add moderation/report/block features, rate limits,
  privacy policy, terms, and age-appropriate safeguards.
- This starter server does not store chat messages or provide durable user accounts.
