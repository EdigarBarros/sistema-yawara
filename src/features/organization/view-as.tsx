"use client";

import { useRouter } from "next/navigation";
import { Eye, LogOut, Pencil } from "lucide-react";
import type { Member } from "@/types";
import { services } from "@/services";
import { useAccess } from "@/hooks/use-access";
import { useAction } from "@/hooks/use-action";
import { useDirectory } from "@/hooks/use-data";
import { isDemoMode } from "@/lib/mode";
import { isSupportRole } from "@/lib/support";
import { useSession } from "@/stores/session";
import { Button } from "@/components/ui/button";
import { confirmAction } from "@/components/shared/confirm";
import { cn } from "@/lib/utils";

/**
 * "Ver como" (só a conta de Suporte do sistema): a interface passa a usar a
 * identidade da pessoa — mesmas telas, permissões e dados —, sem entrar na
 * conta dela. O servidor confere o suporte a cada operação e registra tudo na
 * auditoria (functions/src/core/actor.ts).
 */
export function ViewAsButton({ member }: { member: Member }) {
  const router = useRouter();
  const access = useAccess();
  const dir = useDirectory();
  const viewAs = useSession((s) => s.viewAs);
  // Sem aviso passageiro: a faixa fixa do topo já diz de quem é a visão.
  const start = useAction(() => services.organization.startViewAs(member.id));

  const allowed =
    !viewAs && isSupportRole(access.role?.id) && member.id !== access.user?.id && member.status === "active" && !isSupportRole(member.roleId);
  if (!allowed) return null;

  return (
    <Button
      variant="primary"
      loading={start.pending}
      onClick={async () => {
        const target = await start.runSafe();
        if (!target || !access.user) return;
        const next = {
          uid: target.uid,
          name: target.name,
          roleName: dir.role(target.roleId)?.name,
          realUid: access.user.id,
          acting: false,
          returnTo: `${window.location.pathname}${window.location.search}`,
        };
        // Demonstração: troca a identidade aqui. Firebase: a ponte de sessão troca quando o retrato da pessoa chega.
        useSession.setState(isDemoMode ? { viewAs: next, userId: target.uid } : { viewAs: next });
        router.push("/inicio");
      }}
    >
      <Eye /> Ver como {member.name.split(" ")[0]}
    </Button>
  );
}

/**
 * Faixa fixa (junto com o topo) enquanto o suporte está na visão de outra pessoa.
 * Começa só para olhar; "Agir como" libera as alterações, que ficam no nome dela.
 */
export function ViewAsBanner() {
  const router = useRouter();
  const viewAs = useSession((s) => s.viewAs);
  const stop = useAction(async () => {
    if (!viewAs) return;
    // Registro de saída: melhor esforço (a visão termina mesmo se falhar).
    await services.organization.stopViewAs(viewAs.uid).catch(() => undefined);
  });
  if (!viewAs) return null;
  const first = viewAs.name.split(" ")[0];

  const leave = async () => {
    const returnTo = viewAs.returnTo || "/inicio";
    useSession.setState(isDemoMode ? { viewAs: null, userId: viewAs.realUid } : { viewAs: null });
    await stop.runSafe();
    router.push(returnTo);
  };
  const toggleActing = async () => {
    if (!viewAs.acting) {
      const ok = await confirmAction({
        title: `Agir como ${first}?`,
        description: `A partir de agora, o que você fizer (vendas, edições, exclusões) será gravado no nome de ${viewAs.name}. A auditoria registra que foi o suporte agindo em nome dela(e). Dá para voltar a só olhar quando quiser.`,
        confirmLabel: `Agir como ${first}`,
        tone: "danger",
      });
      if (!ok) return;
    }
    const current = useSession.getState().viewAs;
    if (current) useSession.setState({ viewAs: { ...current, acting: !current.acting } });
  };

  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-x-3 gap-y-1.5 px-3 py-1.5 text-[13px] shadow-md sm:justify-center sm:px-4",
        viewAs.acting ? "bg-[linear-gradient(90deg,#9f2a22,#c0392f,#9f2a22)] text-white" : "bg-[linear-gradient(90deg,#b28413,#e1af37,#b28413)] text-[#1a1200]",
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
        {viewAs.acting ? <Pencil className="size-4 shrink-0" aria-hidden /> : <Eye className="size-4 shrink-0" aria-hidden />}
        <span className="min-w-0 leading-tight">
          <span className="block truncate">
            {viewAs.acting ? "Agindo como" : "Vendo como"} <b>{viewAs.name}</b>
            <span className="hidden sm:inline">{viewAs.roleName ? ` (${viewAs.roleName})` : ""}</span>
          </span>
          <span className="block truncate text-[12px] opacity-85">{viewAs.acting ? "Fica no nome dela(e)" : "Só olhando"}
            <span className="hidden sm:inline">{viewAs.acting ? ": o que fizer é gravado" : ": nada é gravado"}</span></span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => void toggleActing()}
          className={cn(
            "press inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
            viewAs.acting ? "border-white/50 text-white hover:bg-white/10" : "border-[#1a1200]/40 text-[#1a1200] hover:bg-black/5",
          )}
        >
          {viewAs.acting ? (
            <>
              <Eye className="size-3.5" aria-hidden /> Só olhar
            </>
          ) : (
            <>
              <Pencil className="size-3.5" aria-hidden /> Agir como
            </>
          )}
        </button>
        <button
          type="button"
          onClick={leave}
          disabled={stop.pending}
          className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1a1200] px-3 text-[12.5px] font-bold text-[#f3d27c] hover:bg-black disabled:opacity-60"
        >
          <LogOut className="size-3.5" aria-hidden /> Sair
        </button>
      </span>
    </div>
  );
}
