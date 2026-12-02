/* Adds a Show / Hide button to every password box on the page, including boxes added later. */
(function () {
  function attach(input) {
    if (input.dataset.sp) return; input.dataset.sp = '1';
    var wrap = document.createElement('span');
    wrap.style.cssText = 'position:relative;display:block;width:100%';
    input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
    input.style.paddingRight = '64px';
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Show'; b.setAttribute('aria-label', 'Show password');
    b.style.cssText = 'position:absolute;right:8px;top:50%;transform:translateY(-50%);background:none;border:none;color:#C8860A;font-size:12px;font-weight:600;cursor:pointer;padding:6px;font-family:inherit';
    b.onclick = function (e) {
      e.preventDefault();
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show';
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    };
    wrap.appendChild(b);
  }
  function scan() { document.querySelectorAll('input[type="password"]').forEach(attach); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})();
