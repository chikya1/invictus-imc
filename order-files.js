/* Shared helpers for order drawings: upload up to 5 files, and show them in a slider. */
(function () {
  var MAX_FILES = 5, MAX_MB = 50;
  var ACCEPT = '';
  var BLOCKED = /\.(exe|msi|bat|cmd|com|scr|sh|ps1|vbs|jar|js|mjs|php|py|html?|svg|dll|apk)$/i;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safe(n) { return String(n || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(-60); }
  function ext(n) { var m = /\.([A-Za-z0-9]{1,6})$/.exec(n || ''); return m ? m[1].toUpperCase() : 'FILE'; }
  function isImg(f) { return /^image\//.test(f.type || '') || /\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(f.url || f.name || ''); }

  var css = '.ofs{position:relative;margin-bottom:20px;border:1px solid #E2E0DC;background:#fff}' +
    '.ofs-slide{display:none;min-height:240px;align-items:center;justify-content:center;padding:8px}.ofs-slide.on{display:flex}' +
    '.ofs-slide img{max-width:100%;max-height:420px;object-fit:contain}' +
    '.ofs-file{text-align:center;padding:30px 16px;font-family:inherit}.ofs-ext{display:inline-block;font-size:22px;font-weight:600;letter-spacing:2px;color:#C8860A;border:2px solid #C8860A;padding:14px 18px;margin-bottom:12px}' +
    '.ofs-name{font-size:13px;color:#333;word-break:break-all;margin-bottom:10px}.ofs-open{display:inline-block;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;font-weight:600;background:#C8860A;color:#0A0A0A;padding:10px 18px;text-decoration:none}' +
    '.ofs-btn{position:absolute;top:50%;transform:translateY(-50%);width:36px;height:36px;border:1px solid #E2E0DC;background:rgba(255,255,255,.92);cursor:pointer;font-size:18px;line-height:1;z-index:2}' +
    '.ofs-prev{left:6px}.ofs-next{right:6px}.ofs-bar{display:flex;justify-content:center;align-items:center;gap:6px;padding:8px;border-top:1px solid #E2E0DC;font-size:11px;color:#666}' +
    '.ofs-dot{width:8px;height:8px;border-radius:50%;background:#ccc;cursor:pointer}.ofs-dot.on{background:#C8860A}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  window.OrderFiles = {
    MAX_FILES: MAX_FILES, ACCEPT: ACCEPT, isImg: isImg,
    // Check a FileList before upload. Returns an error text, or '' if fine.
    check: function (files, required) {
      var n = files ? files.length : 0;
      if (required && n < 1) return 'Please add at least 1 drawing or file.';
      if (n > MAX_FILES) return 'You can add up to ' + MAX_FILES + ' files.';
      for (var i = 0; i < n; i++) {
        if (BLOCKED.test(files[i].name)) return files[i].name + ' is not an allowed file type. Please use drawings, images, PDF or CAD files.';
        if (files[i].size > MAX_MB * 1024 * 1024) return files[i].name + ' is over ' + MAX_MB + ' MB.';
      }
      return '';
    },
    // Upload to the public order-drawings bucket. Returns [{url,name,type,size}]. Throws on failure.
    upload: async function (files, code, supaUrl, key, onProgress) {
      var out = [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        if (onProgress) onProgress(i + 1, files.length);
        var name = code + '-' + (i + 1) + '-' + safe(f.name);
        var r = await fetch(supaUrl + '/storage/v1/object/order-drawings/' + name, { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': f.type || 'application/octet-stream' }, body: f });
        if (!r.ok) throw new Error('Upload failed for ' + f.name);
        out.push({ url: supaUrl + '/storage/v1/object/public/order-drawings/' + name, name: f.name, type: f.type || '', size: f.size });
      }
      return out;
    },
    // The url to keep in the old single drawing column: first image, else first file.
    primaryUrl: function (list) { for (var i = 0; i < list.length; i++) if (isImg(list[i])) return list[i].url; return list.length ? list[0].url : null; },
    files: function (o) {
      if (o && Array.isArray(o.drawing_files) && o.drawing_files.length) return o.drawing_files;
      if (o && o.drawing_url) return [{ url: o.drawing_url, name: 'Drawing', type: '' }];
      return [];
    },
    slider: function (o) {
      var list = this.files(o); if (!list.length) return '';
      var slides = list.map(function (f, i) {
        var body = isImg(f) ? '<img src="' + esc(f.url) + '" alt="' + esc(f.name || 'Drawing') + '" />'
          : '<div class="ofs-file"><div class="ofs-ext">' + esc(ext(f.name || f.url)) + '</div><div class="ofs-name">' + esc(f.name || 'File') + '</div><a class="ofs-open" href="' + esc(f.url) + '" target="_blank" rel="noopener">Open file</a></div>';
        return '<div class="ofs-slide' + (i === 0 ? ' on' : '') + '">' + body + '</div>';
      }).join('');
      var multi = list.length > 1;
      var dots = list.map(function (f, i) { return '<span class="ofs-dot' + (i === 0 ? ' on' : '') + '" onclick="OrderFiles.to(this,' + i + ')"></span>'; }).join('');
      return '<div class="ofs">' + slides + (multi ? '<button type="button" class="ofs-btn ofs-prev" onclick="OrderFiles.go(this,-1)" aria-label="Previous">&#8249;</button><button type="button" class="ofs-btn ofs-next" onclick="OrderFiles.go(this,1)" aria-label="Next">&#8250;</button><div class="ofs-bar">' + dots + '<span style="margin-left:8px">1 / ' + list.length + '</span></div>' : '') + '</div>';
    },
    to: function (el, i) {
      var root = el.closest('.ofs'), s = root.querySelectorAll('.ofs-slide'), d = root.querySelectorAll('.ofs-dot');
      s.forEach(function (x, k) { x.classList.toggle('on', k === i); }); d.forEach(function (x, k) { x.classList.toggle('on', k === i); });
      var c = root.querySelector('.ofs-bar span:last-child'); if (c) c.textContent = (i + 1) + ' / ' + s.length;
    },
    go: function (btn, dir) {
      var root = btn.closest('.ofs'), s = root.querySelectorAll('.ofs-slide'), cur = 0;
      s.forEach(function (x, k) { if (x.classList.contains('on')) cur = k; });
      this.to(btn, (cur + dir + s.length) % s.length);
    }
  };
})();
