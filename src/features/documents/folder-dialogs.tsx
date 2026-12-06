"use client";

import { useState } from "react";
import type { DocumentFolder } from "@/types";
import { services } from "@/services";
import { useAction } from "@/hooks/use-action";
import { checkFolderName } from "@/lib/document-folders";
import { errorMessage } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { FormAlert } from "@/components/shared/form-alert";

type Props =
  | { open: boolean; onOpenChange: (o: boolean) => void; mode: "create"; categoryId: string; parentId: string | null; where: string; onDone?: (f: DocumentFolder) => void }
  | { open: boolean; onOpenChange: (o: boolean) => void; mode: "rename"; folder: DocumentFolder; onDone?: (f: DocumentFolder) => void };

/** Criar pasta (na categoria/pasta atual) ou renomear uma pasta. */
export function FolderNameDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <FolderNameBody {...props} />}
    </Dialog>
  );
}

function FolderNameBody(props: Props) {
  const [name, setName] = useState(props.mode === "rename" ? props.folder.name : "");
  const [error, setError] = useState<string>();
  const save = useAction(
    (value: string) =>
      props.mode === "create"
        ? services.documents.createFolder({ name: value, categoryId: props.categoryId, parentId: props.parentId })
        : services.documents.renameFolder(props.folder.id, value),
    { success: props.mode === "create" ? "Pasta criada" : "Pasta renomeada", silentError: true },
  );

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const checked = checkFolderName(name);
    if ("error" in checked) {
      setError(checked.error);
      return;
    }
    setError(undefined);
    try {
      const folder = await save.run(checked.name);
      props.onOpenChange(false);
      props.onDone?.(folder);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <DialogContent
      size="sm"
      title={props.mode === "create" ? "Nova pasta" : "Renomear pasta"}
      description={props.mode === "create" ? `A pasta será criada em: ${props.where}.` : "Os documentos da pasta não mudam."}
      footer={
        <>
          <Button variant="ghost" onClick={() => props.onOpenChange(false)}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.pending}>
            {props.mode === "create" ? "Criar pasta" : "Salvar"}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        <Field label="Nome da pasta" required>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Patrocínios 2026" maxLength={80} />
        </Field>
        <FormAlert message={error} className="mt-4" />
      </form>
    </DialogContent>
  );
}
