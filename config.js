/* SA & Broker Comm Claim settings. Same Google client and token Worker as SA Hub / VSO Order / Follow Up Cust / Bill Of Sale (not secrets).
   drive.js reads window.HUB_CONFIG. Scope drive.file: the app only sees the file it created itself ("Data SA Broker Comm Claim"),
   kept in the shared Drive folder "SA Hub Data". The origin is https://mohdridzuan87.github.io, so a Google sign-in already
   made in SA Hub or another app is reused here. */
window.HUB_CONFIG = {
  googleClientId: "257910466877-hrdm7uu70uskqnamkk3232gbefpvi92m.apps.googleusercontent.com",
  tokenServer: "https://fuc-token.mohdridzuanjasni.workers.dev",
  driveFileName: "Data SA Broker Comm Claim",
  driveFolderName: "SA Hub Data"
};
