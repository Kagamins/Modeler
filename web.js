// Lets the prototype save files on an ordinary website. The editor asks its host for a
// "downloads" service; here that service is a normal browser download.
(() => {
  if (window.claude) return;
  const types = { json: 'application/json', png: 'image/png', zip: 'application/zip', glb: 'model/gltf-binary' };
  const downloads = {
    async save({ filename, data }) {
      const type = types[filename.split('.').pop().toLowerCase()] || 'application/octet-stream';
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.hidden = true;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
  };
  window.claude = { use: async name => { if (name === 'downloads') return downloads; throw new Error('Not available: ' + name); } };
})();
