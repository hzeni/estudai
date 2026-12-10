// Compressão das imagens coladas/enviadas nas anotações.
// Equilíbrio entre nitidez (texto de prints e slides legível) e espaço no banco.
// - lado maior até 1600 px (antes 900 px)
// - testa WebP/JPEG com qualidade 0,82 e PNG (sem perda, ótimo para prints de texto) e fica com o menor;
//   PNG ganha se for no máximo 15% maior que o com perda
// - limite de ~400 KB por imagem: se passar, baixa a qualidade (0,74) e depois o tamanho aos poucos (até 1200 px)
(() => {
  const LADO_MAX = 1600, LADO_MIN = 1200, QUALIDADE = 0.82, LIMITE = 400 * 1024;

  function carregar(fonte) {
    return new Promise((ok, falha) => {
      const img = new Image();
      let url = null;
      if (typeof fonte === "string") img.src = fonte;
      else { url = URL.createObjectURL(fonte); img.src = url; }
      img.onload = () => { if (url) URL.revokeObjectURL(url); ok(img); };
      img.onerror = (e) => { if (url) URL.revokeObjectURL(url); falha(e); };
    });
  }
  function lerComoDataURL(arquivo) {
    return new Promise((ok, falha) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = falha;
      r.readAsDataURL(arquivo);
    });
  }
  function desenhar(img, lado) {
    let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const maior = Math.max(w, h);
    if (maior > lado) { w = Math.round(w * lado / maior); h = Math.round(h * lado / maior); }
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return c;
  }
  function comPerda(c, q) {
    const webp = c.toDataURL("image/webp", q);
    const jpg = c.toDataURL("image/jpeg", q);
    return webp.startsWith("data:image/webp") && webp.length < jpg.length ? webp : jpg;
  }
  function melhor(c, q, testarPng) {
    const lossy = comPerda(c, q);
    if (testarPng) {
      const png = c.toDataURL("image/png");
      if (png.length <= lossy.length * 1.15) return png;
    }
    return lossy;
  }

  // fonte: File/Blob ou data URL. Devolve data URL comprimido.
  async function comprimir(fonte) {
    const original = typeof fonte === "string" ? fonte : null;
    const img = await carregar(fonte);
    let lado = LADO_MAX, q = QUALIDADE;
    let c = desenhar(img, lado);
    let r = melhor(c, q, true);
    while (r.length > LIMITE) {
      if (q > 0.74) q = 0.74;
      else if (lado > LADO_MIN) { lado = Math.max(LADO_MIN, Math.round(lado * 0.875)); c = desenhar(img, lado); }
      else break;
      r = melhor(c, q, false);
    }
    // imagem pequena que já vinha menor do que o resultado: mantém o original
    if (original && original.length <= r.length) return original;
    if (!original && fonte.size && fonte.size * 1.37 <= r.length && Math.max(img.naturalWidth, img.naturalHeight) <= LADO_MAX && /^image\/(png|jpeg|webp|gif)$/.test(fonte.type)) {
      return await lerComoDataURL(fonte);
    }
    return r;
  }

  window.estudaiComprimirImagem = comprimir;
})();
