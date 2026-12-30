# EstudAI 4.0

Gerenciador de estudos para concursos. Página estática publicada pelo GitHub Pages,
com os dados guardados no Supabase (cada usuário só enxerga os próprios dados).

- `index.html` – página e tela de login
- `boot.js` – login no Supabase e carregamento do app (abre offline com o login salvo)
- `storage.js` – camada de armazenamento (Supabase + cópia no aparelho e fila de envio offline)
- `sw.js` – service worker: guarda o app no aparelho para abrir sem internet
- `vendor/supabase.js` – biblioteca do Supabase servida pelo próprio site (funciona offline)
- `app.js` – o aplicativo (versão compilada)
- `leiseca.js` – aba Lei Seca (leitura das leis, grifos, andamento)
- `supabase/functions/leis-planalto/` – função que importa a lei do Planalto, limpa o texto e confere mudanças toda semana
- `supabase/leis.sql` – estrutura interna usada por essa função
- `config.js` – endereço e chave pública do projeto Supabase
- `supabase/schema.sql` – estrutura do banco (rodar uma vez no SQL Editor)

## Uso offline

- Com internet, o app guarda no aparelho uma cópia de todos os dados (as anotações vêm por último, em lotes).
- Sem internet, abre normalmente com o login salvo e lê tudo da cópia local.
- O que for feito offline (resolver questões, registrar estudos, editar) entra numa fila e é enviado
  sozinho quando a conexão volta. Um aviso no canto inferior esquerdo mostra quando está offline ou enviando.
- Ao publicar uma versão nova, atualize `?v=` em `index.html` (boot.js), em `boot.js` (app.js) e a lista/`VERSION` em `sw.js`.
