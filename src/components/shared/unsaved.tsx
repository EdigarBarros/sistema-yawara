/** Aviso no rodapé de telas de edição: aparece assim que algo muda e some ao salvar. */
export function UnsavedNote({ dirty }: { dirty: boolean }) {
  if (!dirty) return null;
  return (
    <span role="status" className="mr-auto inline-flex items-center gap-2 self-center text-[12.5px] font-medium text-warn">
      <span className="size-1.5 rounded-full bg-warn" aria-hidden />
      Alterações não salvas
    </span>
  );
}
