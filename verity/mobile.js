// Verity — detects phones / small screens and switches the page to its mobile layout.
(function(){
  'use strict';
  var root=document.documentElement,ua=navigator.userAgent||'';
  var uaPhone=/Android.+Mobile|iPhone|iPod|Windows Phone|IEMobile|Opera Mini|CriOS|FxiOS|Mobile Safari/i.test(ua)||
              !!(navigator.userAgentData&&navigator.userAgentData.mobile===true);
  var narrow=window.matchMedia?window.matchMedia('(max-width: 700px)'):null;
  var coarse=window.matchMedia?window.matchMedia('(pointer: coarse)'):null;
  function apply(){
    var mobile=uaPhone||!!(narrow&&narrow.matches);
    root.classList.toggle('mobile',mobile);                                   // phone OR narrow window
    root.classList.toggle('phone',uaPhone);                                   // actually a phone
    root.classList.toggle('touch',!!(coarse&&coarse.matches)||(uaPhone&&(navigator.maxTouchPoints||0)>0));
    if(!mobile)root.classList.remove('drawer-open');
  }
  apply();
  [narrow,coarse].forEach(function(mq){if(!mq)return;if(mq.addEventListener)mq.addEventListener('change',apply);else if(mq.addListener)mq.addListener(apply);});
})();
