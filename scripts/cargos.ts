/**
 * TROCA DE CARGO DE INTEGRANTES (direto no banco)
 * ---------------------------------------------------------------------------
 * Para quando o painel da Central não deixa fazer a troca. Faz o mesmo que a
 * edição de integrante: muda o cargo em members/{uid}, recalcula o acesso
 * (userAccess), encerra as sessões abertas da pessoa e grava na auditoria.
 *
 * Segurança:
 *  - Sem --aplicar, é só um ENSAIO: mostra o que seria feito.
 *  - Com --aplicar, pede para digitar o id do projeto.
 *  - Só troca integrantes ATIVOS, para cargos ATIVOS. O cargo "Suporte do
 *    sistema" não entra aqui (use `npm run suporte`).
 *  - Recusa a troca se deixar a Central sem nenhum administrador ativo
 *    (cargo com organization.admin).
 *  - Departamentos adicionais da pessoa são mantidos.
 *
 * Uso (no Cloud Shell, dentro da pasta do projeto):
 *   npm run cargo -- --project <id> --listar
 *   npm run cargo -- --project <id> --trocar email@x.com="Nome do cargo" [--trocar outro@x.com=id-do-cargo ...]            # ensaio
 *   npm run cargo -- --project <id> --trocar email@x.com="Nome do cargo" [--trocar ...] --aplicar                         # de verdade
 * O cargo pode ser o nome (sem diferença de maiúsculas/acentos) ou o id.
 */
import { createInterface } from "node:readline/promises";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { computeAccess } from "../src/lib/access-tokens";
import { isSupportRole } from "../src/lib/support";
import type { Member, Role } from "../src/types";

const AUDIT_RETENTION_DAYS = 1825;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

function values(name: string) {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === `--${name}` && process.argv[i + 1]) out.push(process.argv[i + 1]);
  });
  return out;
}

async function main() {
  const project = values("project")[0];
  const apply = process.argv.includes("--aplicar");
  const list = process.argv.includes("--listar");
  if (!project) throw new Error("Informe --project <id-do-projeto>.");

  const swaps = values("trocar").map((s) => {
    const i = s.indexOf("=");
    const email = (i > 0 ? s.slice(0, i) : "").trim().toLowerCase();
    const roleRef = i > 0 ? s.slice(i + 1).trim() : "";
    if (!EMAIL.test(email) || !roleRef) throw new Error(`Use --trocar email=cargo (recebido: "${s}").`);
    return { email, roleRef };
  });
  if (!list && swaps.length === 0) throw new Error('Informe --listar ou pelo menos um --trocar email="Cargo".');
  if (new Set(swaps.map((s) => s.email)).size !== swaps.length) throw new Error("O mesmo e-mail aparece em mais de uma troca.");

  const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
  initializeApp(emulator ? { projectId: project } : { projectId: project, credential: applicationDefault() });
  const db = getFirestore();
  db.settings({ ignoreUndefinedProperties: true });
  const auth = getAuth();
  const now = new Date().toISOString();

  console.log(`\nProjeto: ${project}${emulator ? " (EMULADOR)" : ""}`);

  const [roleDocs, memberDocs] = await Promise.all([db.collection("roles").get(), db.collection("members").get()]);
  const roles = new Map(roleDocs.docs.map((d) => [d.id, { id: d.id, ...d.data() } as Role]));
  const members = new Map(memberDocs.docs.map((d) => [d.id, { id: d.id, ...d.data() } as Member]));

  if (list) {
    console.log("\nCargos:");
    for (const r of [...roles.values()].sort((a, b) => a.name.localeCompare(b.name))) {
      const people = [...members.values()].filter((m) => m.roleId === r.id && m.status === "active").map((m) => m.name);
      console.log(`- ${r.name} [id: ${r.id}] ${r.active ? "" : "(INATIVO) "}— ${people.length ? people.join(", ") : "ninguém"}`);
    }
    if (swaps.length === 0) return;
  }

  // Resolve cada troca.
  const plan: { uid: string; email: string; member: Member; from?: Role; to: Role }[] = [];
  for (const s of swaps) {
    const user = await auth.getUserByEmail(s.email).catch(() => null);
    if (!user || user.disabled) throw new Error(`Não existe conta ativa com o e-mail ${s.email}. Nada foi feito.`);
    const member = members.get(user.uid);
    if (!member || member.status !== "active") throw new Error(`${s.email} não tem cadastro ativo na Central. Nada foi feito.`);
    const matches = [...roles.values()].filter((r) => r.id === s.roleRef || norm(r.name) === norm(s.roleRef));
    if (matches.length !== 1) throw new Error(matches.length === 0 ? `Cargo "${s.roleRef}" não encontrado (use --listar). Nada foi feito.` : `Mais de um cargo bate com "${s.roleRef}"; use o id. Nada foi feito.`);
    const to = matches[0];
    if (!to.active) throw new Error(`O cargo "${to.name}" está inativo. Reative-o antes. Nada foi feito.`);
    if (isSupportRole(to.id) || isSupportRole(member.roleId)) throw new Error("O cargo de suporte não é tratado aqui; use `npm run suporte`. Nada foi feito.");
    plan.push({ uid: user.uid, email: s.email, member, from: roles.get(member.roleId), to });
  }

  // A Central precisa continuar com pelo menos um administrador ativo.
  const after = new Map([...members].map(([id, m]) => [id, { ...m, roleId: plan.find((p) => p.uid === id)?.to.id ?? m.roleId }]));
  const admins = [...after.values()].filter((m) => m.status === "active" && roles.get(m.roleId)?.active && roles.get(m.roleId)?.permissions.includes("organization.admin"));
  if (admins.length === 0) throw new Error("Estas trocas deixariam a Central sem nenhum administrador ativo. Nada foi feito.");

  console.log(apply ? "\nModo: APLICAR\n" : "\nModo: ENSAIO (nada será alterado; use --aplicar para executar)\n");
  for (const p of plan) {
    console.log(p.from?.id === p.to.id ? `- ${p.member.name} <${p.email}>: já está em "${p.to.name}" (nada a mudar)` : `- ${p.member.name} <${p.email}>: "${p.from?.name ?? p.member.roleId}" → "${p.to.name}"`);
  }
  const changes = plan.filter((p) => p.from?.id !== p.to.id);
  if (changes.length === 0) return console.log("\nNada a mudar.");
  if (!apply) return console.log("\nEnsaio concluído. Nada foi alterado. Para executar, rode de novo com --aplicar.");

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(`\nDigite o id do projeto (${project}) para confirmar: `);
  rl.close();
  if (answer.trim() !== project) throw new Error("Confirmação não confere. Nada foi alterado.");

  for (const p of changes) {
    await db.runTransaction(async (tx) => {
      const [memberSnap, roleSnap, accessSnap] = await Promise.all([tx.get(db.doc(`members/${p.uid}`)), tx.get(db.doc(`roles/${p.to.id}`)), tx.get(db.doc(`userAccess/${p.uid}`))]);
      if (!memberSnap.exists || memberSnap.get("status") !== "active") throw new Error(`${p.email} mudou de situação durante a execução.`);
      if (!roleSnap.exists || !roleSnap.get("active")) throw new Error(`O cargo "${p.to.name}" mudou durante a execução.`);
      const role = { id: p.to.id, ...roleSnap.data() } as Role;
      const member = { id: p.uid, ...memberSnap.data(), roleId: role.id } as Member;
      tx.update(db.doc(`members/${p.uid}`), { roleId: role.id, updatedAt: now });
      tx.set(db.doc(`userAccess/${p.uid}`), computeAccess(member, role, Number(accessSnap.get("version") ?? 0), now));
    });
    await auth.revokeRefreshTokens(p.uid);
    await db.collection("auditLogs").add({
      at: now,
      actorId: "script",
      actorName: "Script de cargos",
      action: "organization.updateMember",
      module: "organization",
      resourceType: "member",
      resourceId: p.uid,
      outcome: "success",
      summary: `Integrante ${p.member.name}: cargo ${p.from?.name ?? p.member.roleId} → ${p.to.name} (script de cargos)`,
      expireAt: Timestamp.fromMillis(Date.now() + AUDIT_RETENTION_DAYS * 86_400_000),
    });
    console.log(`ok: ${p.member.name} agora é ${p.to.name}`);
  }
  console.log("\nPronto. As pessoas trocadas precisam sair e entrar de novo para valer na sessão.");
}

main().catch((e) => {
  console.error(`\nErro: ${(e as Error).message}`);
  process.exit(1);
});
