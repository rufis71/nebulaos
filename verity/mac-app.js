(function(){
  'use strict';
  var b64=self.VERITY_MAC_B64||'';
  var cmd="mkdir -p ~/VerityMenu && cd ~/VerityMenu && openssl base64 -d <<'VERITY_EOF' | tar xz\n"+b64+"\nVERITY_EOF\nbash build.sh\n";
  var ta=document.getElementById('code');ta.value=cmd;
  var isMac=/mac/i.test((navigator.userAgentData&&navigator.userAgentData.platform)||navigator.platform||'');
  if(!isMac)document.getElementById('notmac').style.display='block';
  document.getElementById('copy').addEventListener('click',function(){
    var done=function(){document.getElementById('copied').textContent='Copied! Now paste it into Terminal.';};
    var fallback=function(){ta.focus();ta.select();try{document.execCommand('copy');done();}catch(e){document.getElementById('copied').textContent='Select the code box and press ⌘C.';}};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(cmd).then(done,fallback);else fallback();
  });
})();
