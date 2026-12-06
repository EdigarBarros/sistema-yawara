import { getViewAs } from "@/stores/session";
import { ServiceError } from "./errors";

export const VIEW_ONLY_MESSAGE =
  "Você está só olhando a Central como outra pessoa, então nada foi gravado. Para fazer alterações em nome dela, toque em “Agir como” na faixa dourada do topo.";

/** "Ver como" somente leitura: recusa qualquer gravação antes de ela sair do aparelho. */
export function assertNotViewOnly() {
  const viewAs = getViewAs();
  if (viewAs && !viewAs.acting) throw new ServiceError("forbidden", VIEW_ONLY_MESSAGE);
}

/** A interface está no "ver como" só para olhar. */
export function isViewOnly() {
  const viewAs = getViewAs();
  return !!viewAs && !viewAs.acting;
}
