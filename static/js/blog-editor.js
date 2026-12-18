(function(){
  function initBlogEditor(){
    const root=document.querySelector('[data-page-script]'); if(!root||root.dataset.blogReady)return; root.dataset.blogReady='1';
    const editor=root.querySelector('[data-blog-editor]'), source=root.querySelector('.blog-content-source'), form=root.querySelector('[data-blog-form]');
    if(!editor||!source||!form)return;
    const words=root.querySelector('[data-word-count]'), read=root.querySelector('[data-read-time]');
    function sync(){source.value=editor.innerHTML;const text=editor.innerText.trim();const count=text?text.split(/\s+/).length:0;if(words)words.textContent=count+' words';if(read)read.textContent=Math.max(1,Math.ceil(count/220))+' min read';}
    root.querySelectorAll('[data-command]').forEach(button=>button.addEventListener('click',()=>{editor.focus();document.execCommand(button.dataset.command,false,button.dataset.value||null);sync()}));
    root.querySelector('[data-link]')?.addEventListener('click',()=>{const url=prompt('Paste a web link');if(url&&/^https?:\/\//i.test(url)){editor.focus();document.execCommand('createLink',false,url);sync()}});
    editor.addEventListener('input',sync);form.addEventListener('submit',sync);sync();
    const file=root.querySelector('input[type=file][name=cover]'), preview=root.querySelector('[data-cover-preview]');file?.addEventListener('change',()=>{const f=file.files?.[0];if(!f||!f.type.startsWith('image/'))return;const reader=new FileReader();reader.onload=()=>{preview.src=reader.result;preview.hidden=false};reader.readAsDataURL(f)});
  }
  function initShare(){document.querySelectorAll('[data-blog-share]').forEach(button=>{if(button.dataset.ready)return;button.dataset.ready='1';button.addEventListener('click',async()=>{try{if(navigator.share)await navigator.share({title:document.title,url:location.href});else{await navigator.clipboard.writeText(location.href);button.firstChild.textContent='Link copied'}const endpoint=button.dataset.shareEndpoint;if(endpoint){const token=document.querySelector('meta[name="csrf-token"]')?.content||'';const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'X-CSRFToken':token,'X-Requested-With':'XMLHttpRequest'}});if(response.ok){const data=await response.json();const count=button.querySelector('[data-blog-share-count]');if(count)count.textContent=data.shares}}}catch(_){}})})}
  initBlogEditor();initShare();document.addEventListener('pixashare:pagechange',()=>{initBlogEditor();initShare()});
})();
