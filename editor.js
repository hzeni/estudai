// Editor de anotações com cara de Word: tabelas, linha divisória, caixas de destaque,
// recuo, sobrescrito/subscrito, lista de tarefas e uma tipografia mais organizada
// (títulos, parágrafos, listas e tabelas com cabeçalho e linhas alternadas).
// O app chama window.estudaiEditorSetup(Quill) antes de criar o editor.
(() => {
  const css = `
  /* ---------- Tipografia ---------- */
  html body .ql-editor{line-height:1.6}
  html body .ql-editor p{margin:0 0 .6rem!important;line-height:1.6!important}
  html body .ql-editor h1{font-size:1.45rem;font-weight:800;color:#facc15;line-height:1.3;margin:1.6rem 0 .7rem;padding-bottom:.35rem;border-bottom:1px solid rgba(250,204,21,.25)}
  html body .ql-editor h2{font-size:1.18rem;font-weight:700;color:#93c5fd;line-height:1.35;margin:1.25rem 0 .55rem}
  html body .ql-editor h3{font-size:1.03rem;font-weight:700;color:#e4e4e7;line-height:1.4;margin:1rem 0 .45rem}
  html body .ql-editor > h1:first-child,html body .ql-editor > h2:first-child,html body .ql-editor > h3:first-child{margin-top:.2rem}
  html body .ql-editor h1:empty,html body .ql-editor h2:empty,html body .ql-editor h3:empty{border:0;margin:0;padding:0}
  html body .ql-editor ol{margin:0 0 .7rem;padding-left:.6em}
  html body .ql-editor li{margin:0 0 .3rem;line-height:1.55}
  html body .ql-editor strong{color:#f4f4f5}
  html body .ql-editor a{color:#60a5fa}
  html body .ql-editor sub,html body .ql-editor sup{font-size:.72em}
  html body .ql-editor li[data-list=checked]>.ql-ui,html body .ql-editor li[data-list=unchecked]>.ql-ui{color:#facc15}
  html body .ql-editor li[data-list=checked]{color:#71717a;text-decoration:line-through}

  /* ---------- Citação e bloco de código ---------- */
  html body .ql-editor blockquote{border-left:4px solid #facc15;background:rgba(250,204,21,.06);margin:0 0 .6rem;padding:.55rem .9rem;border-radius:0 8px 8px 0;color:#e4e4e7}
  html body .ql-editor blockquote + blockquote{margin-top:-.6rem;border-radius:0 0 8px 0;padding-top:0}
  html body .ql-editor pre.ql-code-block-container,html body .ql-snow .ql-editor pre.ql-code-block-container{background:#09090b;border:1px solid #27272a;border-radius:8px;padding:.7rem .9rem;margin:0 0 .8rem;font-family:"JetBrains Mono",monospace;font-size:.85em;color:#e4e4e7}

  /* ---------- Caixas de destaque ---------- */
  html body .ql-editor .ql-callout-atencao,html body .ql-editor .ql-callout-dica,html body .ql-editor .ql-callout-nota{padding:.55rem .9rem!important;margin:0 0 .7rem!important;border-left:4px solid;border-radius:0 8px 8px 0}
  html body .ql-editor .ql-callout-atencao{border-color:#ef4444;background:rgba(239,68,68,.09)}
  html body .ql-editor .ql-callout-dica{border-color:#22c55e;background:rgba(34,197,94,.08)}
  html body .ql-editor .ql-callout-nota{border-color:#60a5fa;background:rgba(96,165,250,.09)}
  html body .ql-editor .ql-callout-atencao + .ql-callout-atencao,html body .ql-editor .ql-callout-dica + .ql-callout-dica,html body .ql-editor .ql-callout-nota + .ql-callout-nota{margin-top:-.7rem!important;padding-top:0!important;border-radius:0 0 8px 0}

  /* ---------- Linha divisória ---------- */
  html body .ql-editor hr{border:0;border-top:1px solid #3f3f46;margin:1.1rem 0;height:0}

  /* ---------- Tabelas (estilo "tabela com cabeçalho" do Word, adaptado ao modo escuro) ---------- */
  html body .ql-editor table{border:1px solid #3f3f46!important;border-collapse:collapse;width:100%;margin:.4rem 0 1rem;font-size:.9em;table-layout:auto}
  html body .ql-editor td{border:1px solid #3f3f46;padding:.45rem .65rem;vertical-align:top;line-height:1.5;color:#d4d4d8;min-width:3.5rem;word-break:normal!important;overflow-wrap:normal!important}
  html body .ql-editor tr:first-child td{background:#1f3864;color:#fff;font-weight:700;border-color:#2c4c80}
  html body .ql-editor tr:first-child td strong{color:#fff}
  html body .ql-editor tr:nth-child(even) td{background:rgba(96,165,250,.09)}
  html body .ql-editor td:first-child{font-weight:600}
  /* tabelas antigas coladas com fundo branco/azul fixo em cada trecho: o estilo acima assume */
  html body .ql-editor td [style*="background-color: white"],html body .ql-editor td [style*="background-color: rgb(255, 255, 255)"],html body .ql-editor td [style*="background-color: rgb(217, 226, 243)"],html body .ql-editor td [style*="background-color: rgb(31, 56, 100)"]{background-color:transparent!important;color:inherit!important}
  html body .study-quill .ql-editor td{cursor:text}
  html body .study-quill .ql-editor td:focus-within{outline:2px solid rgba(250,204,21,.45);outline-offset:-2px}

  /* ---------- Botões novos da barra ---------- */
  .study-quill .ql-snow.ql-toolbar button.ql-table,.study-quill .ql-snow.ql-toolbar button.ql-divider{width:28px}
  .study-quill .ql-snow .ql-picker.ql-callout{width:112px!important}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-label:before,.study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item:before{content:"Caixa"}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item[data-value=atencao]:before,.study-quill .ql-snow .ql-picker.ql-callout .ql-picker-label[data-value=atencao]:before{content:"⚠ Atenção"}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item[data-value=dica]:before,.study-quill .ql-snow .ql-picker.ql-callout .ql-picker-label[data-value=dica]:before{content:"✓ Dica"}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item[data-value=nota]:before,.study-quill .ql-snow .ql-picker.ql-callout .ql-picker-label[data-value=nota]:before{content:"ℹ Nota"}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item:not([data-value]):before{content:"Sem caixa"}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item[data-value=atencao]{color:#fca5a5!important}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item[data-value=dica]{color:#86efac!important}
  .study-quill .ql-snow .ql-picker.ql-callout .ql-picker-item[data-value=nota]{color:#93c5fd!important}

  /* ---------- Menu de tabela ---------- */
  #tb-menu{position:fixed;z-index:10001;background:#18181b;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px;box-shadow:0 20px 40px -10px rgba(0,0,0,.8);font-family:"Open Sans",sans-serif;color:#d4d4d8;width:244px;-webkit-user-select:none;user-select:none}
  #tb-menu .tb-t{font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#71717a;margin:0 0 8px}
  #tb-menu .tb-grid{display:grid;grid-template-columns:repeat(8,24px);gap:3px;margin-bottom:6px}
  #tb-menu .tb-grid i{width:24px;height:24px;border:1px solid #3f3f46;border-radius:4px;background:#0a0a0a;cursor:pointer}
  #tb-menu .tb-grid i.on{background:#facc15;border-color:#facc15}
  #tb-menu .tb-size{font-size:12px;font-weight:700;color:#facc15;text-align:center;min-height:16px;margin-bottom:6px}
  #tb-menu .tb-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px;border-top:1px solid #27272a;padding-top:10px}
  #tb-menu button{background:#27272a;color:#e4e4e7;border:0;border-radius:8px;padding:8px 6px;font-size:11.5px;font-weight:600;cursor:pointer;text-align:center}
  #tb-menu button:hover{background:#3f3f46}
  #tb-menu button.tb-del{background:rgba(239,68,68,.15);color:#fca5a5}
  #tb-menu button.tb-wide{grid-column:1/-1}
  #tb-menu .tb-hint{font-size:11px;color:#71717a;margin:8px 0 0;line-height:1.4}`;
  const st = document.createElement("style");
  st.textContent = css;
  document.head.appendChild(st);

  function setup(Quill) {
    if (!Quill || setup.done) return;
    setup.done = true;
    const Parchment = Quill.import("parchment");

    // Linha divisória (<hr>)
    const BlockEmbed = Quill.import("blots/block/embed");
    class Divider extends BlockEmbed {}
    Divider.blotName = "divider";
    Divider.tagName = "HR";
    Quill.register(Divider, true);

    // Caixas de destaque (classe no parágrafo: ql-callout-atencao / -dica / -nota)
    const Callout = new Parchment.ClassAttributor("callout", "ql-callout", {
      scope: Parchment.Scope.BLOCK,
      whitelist: ["atencao", "dica", "nota"],
    });
    Quill.register({ "formats/callout": Callout }, true);

    const icons = Quill.import("ui/icons");
    if (icons) {
      icons.table = '<svg viewBox="0 0 18 18"><rect class="ql-stroke" height="12" width="12" x="3" y="3" rx="1"></rect><line class="ql-stroke" x1="3" x2="15" y1="7" y2="7"></line><line class="ql-stroke" x1="3" x2="15" y1="11" y2="11"></line><line class="ql-stroke" x1="7" x2="7" y1="7" y2="15"></line><line class="ql-stroke" x1="11" x2="11" y1="7" y2="15"></line><rect class="ql-fill" height="4" width="12" x="3" y="3" rx="1" style="opacity:.45"></rect></svg>';
      icons.divider = '<svg viewBox="0 0 18 18"><line class="ql-stroke" x1="2" x2="16" y1="9" y2="9"></line><line class="ql-stroke" x1="5" x2="13" y1="4.5" y2="4.5" style="opacity:.4"></line><line class="ql-stroke" x1="5" x2="13" y1="13.5" y2="13.5" style="opacity:.4"></line></svg>';
    }
  }

  // Posição logo após a linha atual (para inserir tabela/linha sem quebrar o parágrafo)
  function depoisDaLinha(quill, range) {
    const [line, offset] = quill.getLine(range.index);
    if (!line) return range.index;
    const ini = quill.getIndex(line);
    const vazia = line.length() <= 1;
    if (vazia) return ini;
    if (offset === 0) { quill.insertText(ini, "\n", "user"); return ini; }
    const fim = ini + line.length();
    quill.insertText(fim, "\n", "user");
    return fim;
  }

  function divisoria(quill) {
    const range = quill.getSelection(true) || { index: quill.getLength() - 1 };
    const [line] = quill.getLine(range.index);
    let idx = range.index;
    if (line) {
      const ini = quill.getIndex(line);
      idx = line.length() <= 1 ? ini : ini + line.length();
    }
    quill.insertEmbed(idx, "divider", true, "user");
    quill.setSelection(idx + 1, 0, "silent");
  }

  let menu = null, fecharFora = null;
  function fechar() {
    if (menu) menu.remove();
    menu = null;
    if (fecharFora) {
      document.removeEventListener("pointerdown", fecharFora, true);
      window.removeEventListener("resize", fechar);
      fecharFora = null;
    }
  }

  function tabela(quill, toolbar) {
    if (menu) { fechar(); return; }
    const mod = quill.getModule("table");
    if (!mod) return;
    const range = quill.getSelection(true);
    if (!range) return;
    const dentro = mod.getTable(range)[0] != null;
    const btn = toolbar && toolbar.container ? toolbar.container.querySelector("button.ql-table") : null;

    menu = document.createElement("div");
    menu.id = "tb-menu";
    let html = "";
    if (!dentro) {
      html += '<p class="tb-t">Inserir tabela</p><div class="tb-grid">';
      for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) html += `<i data-r="${r}" data-c="${c}"></i>`;
      html += '</div><div class="tb-size">Escolha linhas × colunas</div>';
      html += '<p class="tb-hint">A 1ª linha vira cabeçalho (azul). Tab passa para a próxima célula.</p>';
    } else {
      html += '<p class="tb-t">Tabela</p><div class="tb-acts">' +
        '<button data-a="insertRowAbove">+ Linha acima</button><button data-a="insertRowBelow">+ Linha abaixo</button>' +
        '<button data-a="insertColumnLeft">+ Coluna à esq.</button><button data-a="insertColumnRight">+ Coluna à dir.</button>' +
        '<button class="tb-del" data-a="deleteRow">Excluir linha</button><button class="tb-del" data-a="deleteColumn">Excluir coluna</button>' +
        '<button class="tb-del tb-wide" data-a="deleteTable">Excluir tabela</button></div>';
    }
    menu.innerHTML = html;
    document.body.appendChild(menu);

    // posiciona abaixo do botão, dentro da tela
    const r = btn ? btn.getBoundingClientRect() : { left: 20, bottom: 80 };
    const w = menu.offsetWidth, h = menu.offsetHeight;
    let left = Math.min(Math.max(8, r.left - 8), window.innerWidth - w - 8);
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
    menu.style.left = left + "px";
    menu.style.top = top + "px";

    // não tira o foco/seleção do editor
    menu.addEventListener("mousedown", (e) => e.preventDefault());

    const cells = menu.querySelectorAll(".tb-grid i");
    const tamanho = menu.querySelector(".tb-size");
    const marcar = (rr, cc) => {
      cells.forEach((el) => el.classList.toggle("on", +el.dataset.r <= rr && +el.dataset.c <= cc));
      if (tamanho) tamanho.textContent = rr ? `${rr} linha${rr > 1 ? "s" : ""} × ${cc} coluna${cc > 1 ? "s" : ""}` : "Escolha linhas × colunas";
    };
    cells.forEach((el) => {
      el.addEventListener("pointerenter", () => marcar(+el.dataset.r, +el.dataset.c));
      el.addEventListener("click", () => {
        const rr = +el.dataset.r, cc = +el.dataset.c;
        fechar();
        quill.focus();
        const idx = depoisDaLinha(quill, range);
        quill.setSelection(idx, 0, "silent");
        mod.insertTable(rr, cc);
        quill.setSelection(idx, 0, "user");
      });
    });
    menu.querySelectorAll("button[data-a]").forEach((b) => {
      b.addEventListener("click", () => {
        const a = b.dataset.a;
        fechar();
        quill.setSelection(range, "silent");
        if (typeof mod[a] === "function") mod[a]();
        quill.focus();
      });
    });

    setTimeout(() => {
      fecharFora = (e) => { if (menu && !menu.contains(e.target) && (!btn || !btn.contains(e.target))) fechar(); };
      document.addEventListener("pointerdown", fecharFora, true);
      window.addEventListener("resize", fechar);
    }, 0);
  }

  window.estudaiEditorSetup = setup;
  window.estudaiTabela = tabela;
  window.estudaiDivisoria = divisoria;
})();

/* Editor de anotações: o giro do mouse sobre a caixa de texto não rola a página de fundo,
   nem quando o texto é curto e a caixa não tem rolagem própria (com texto longo, o CSS
   overscroll-behavior:contain já segura a rolagem dentro da caixa). */
(function(){
  document.addEventListener("wheel", function(e){
    if (e.ctrlKey) return;
    var t = e.target && e.target.closest && e.target.closest(".notes-editor-quill .ql-editor");
    if (t && t.scrollHeight <= t.clientHeight + 1) e.preventDefault();
  }, { passive: false, capture: true });
})();
