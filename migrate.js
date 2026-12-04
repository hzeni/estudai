// Migração única dos dados da aba "Questões inéditas" que o backup do app não inclui
// (pasta, vínculo do caderno com a pasta e progresso de resolução).
const PASTA_ID = "p-legislacao-aduaneira-mx89gsal";
const CADERNO_ID = "ii-ra-01";

const PASTA = { createdAt: 1796345056317, nome: "Legislação Aduaneira", userId: "me" };
const PROGRESSO = {
  cadernoId: "ii-ra-01",
  cfg: { resolucaoAoErrar: true, responderAoClicar: false },
  pos: "q029",
  r_q004: { correta: true, em: 1796344042308, escolha: "E", tentativas: 1 },
  r_q005: { correta: true, em: 1796344200059, escolha: "C", tentativas: 1 },
  r_q018: { correta: true, em: 1796344064800, escolha: "B", tentativas: 1 },
  r_q026: { correta: true, em: 1796344119002, escolha: "E", tentativas: 1 },
  t_q019: 1,
  updatedAt: 1796344437700,
  userId: "me",
  x_q005: ["B", "E", "A"],
  x_q026: ["A"],
};

export async function runMigration(db) {
  const flag = db.doc("_migracoes/v1");
  if ((await flag.get()).exists) return;

  if (!(await db.doc(`qb_pastas/${PASTA_ID}`).get()).exists) await db.doc(`qb_pastas/${PASTA_ID}`).set(PASTA);
  if (!(await db.doc(`qb_progresso/${CADERNO_ID}`).get()).exists) await db.doc(`qb_progresso/${CADERNO_ID}`).set(PROGRESSO);

  // O próprio app cria o caderno na primeira abertura; aqui só se coloca o caderno na pasta.
  for (let i = 0; i < 60; i++) {
    const snap = await db.doc(`qb_cadernos/${CADERNO_ID}`).get();
    if (snap.exists) {
      const data = snap.data();
      if (!data.pastaId) await db.doc(`qb_cadernos/${CADERNO_ID}`).set({ ...data, pastaId: PASTA_ID });
      await flag.set({ feitoEm: Date.now() });
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}
