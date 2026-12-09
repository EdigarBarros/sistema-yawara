"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, FilePlus2, FileText, Files, Folder, FolderOpen, FolderPlus, LayoutGrid, List, Pencil, Share2, Trash2, Upload } from "lucide-react";
import type { DocumentFolder, InstitutionalDocument } from "@/types";
import { useAccess } from "@/hooks/use-access";
import { useDirectory, useDocumentCategories, useDocumentFolders, useDocuments } from "@/hooks/use-data";
import { useAction } from "@/hooks/use-action";
import { services } from "@/services";
import { folderLabel, folderPath, folderSubtree, MAX_FOLDER_DEPTH } from "@/lib/document-folders";
import { canManageDocumentFolder } from "@/lib/policies";
import { confirmAction } from "@/components/shared/confirm";
import { FolderNameDialog } from "@/features/documents/folder-dialogs";
import { ShareFolderDialog } from "@/features/documents/share-folder-dialog";
import { DOCUMENT_STATUS } from "@/lib/labels";
import { formatDate, formatRelative } from "@/lib/format";
import { cn, matchesQuery } from "@/lib/utils";
import { errorMessage } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/form";
import { PageHeader } from "@/components/shared/page";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FilterChips, FilterSelect, SearchInput } from "@/components/shared/filters";
import { EmptyState, ErrorState, RestrictedState } from "@/components/shared/states";
import { ShowcaseGrid } from "@/components/shared/showcase";
import { CountUp, DocShelfCard } from "@/features/documents/doc-shelf";
import { DemoTag, OwnershipBadge, StatusBadge } from "@/components/shared/badges";
import { describeAudience } from "@/components/shared/audience";
import { FileTypeIcon } from "@/components/shared/file-type-icon";
import { AddDocumentDialog } from "@/features/documents/document-form-dialog";
import { BatchUploadDialog } from "@/features/documents/batch-upload-dialog";
import { isDemoMode as usesDemoData, usesFileLinks } from "@/lib/mode";
import { Fab, FilterField, MobileFilters } from "@/components/shared/mobile-filters";
import { useIsPhone } from "@/hooks/use-media";

type StatusFilter = "active" | "archived" | "all";

function DocIcon({ doc }: { doc: InstitutionalDocument }) {
  const file = doc.versions.at(-1)?.file;
  return <FileTypeIcon name={file?.name} isLink={!!file?.url} />;
}

export default function DocumentsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const access = useAccess();
  const dir = useDirectory();
  const enabled = access.canModule("documents");
  const { data, isLoading, isError, error, refetch } = useDocuments(enabled);
  const { data: categories, isError: categoriesFailed, refetch: refetchCategories } = useDocumentCategories();
  const { data: folderData, isError: foldersFailed, refetch: refetchFolders } = useDocumentFolders(enabled);
  const folders = folderData ?? [];
  // Categoria e pasta ficam no endereço: voltar de um documento retorna à mesma pasta.
  const category = params.get("categoria") ?? "";
  const rawFolder = params.get("pasta") ?? "";
  const currentFolder = folders.find((f) => f.id === rawFolder && f.categoryId === category);
  const folderId = currentFolder?.id ?? "";
  const [folderDialog, setFolderDialog] = useState<null | { mode: "create" } | { mode: "rename"; folder: DocumentFolder }>(null);
  const [shareFolder, setShareFolder] = useState<DocumentFolder | null>(null);
  const removeFolder = useAction((id: string) => services.documents.deleteFolder(id), { success: "Pasta apagada" });
  const [dep, setDep] = useState("");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [sort, setSort] = useState("recent");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "cards">("cards");
  // Envio de vários arquivos: `null` = janela fechada; lista = arquivos já escolhidos (ex.: soltos sobre a lista).
  const [batchFiles, setBatchFiles] = useState<File[] | null>(null);
  const [dropping, setDropping] = useState(false);
  const canBatch = access.can("documents.create") && !usesFileLinks;
  const phone = useIsPhone();
  const createOpen = params.get("novo") === "1" && access.can("documents.create");
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const setCreateOpen = (o: boolean) => go({ novo: o ? "1" : null });
  const setCategory = (id: string) => go({ categoria: id || null, pasta: null });
  const openFolder = (id: string | null) => go({ pasta: id });

  if (!enabled) return <RestrictedState />;

  const catName = (id: string) => categories?.find((c) => c.id === id)?.name ?? "—";
  const base = (data ?? []).filter((d) => (status === "all" ? true : status === "archived" ? d.status === "archived" : d.status !== "archived"));
  const searching = query.trim().length > 0;
  // Pasta aberta: só o que está nela. Buscando: tudo o que está dentro da pasta (e subpastas) ou da categoria.
  const scope = searching && folderId ? folderSubtree(folders, folderId) : null;
  const inPlace = (d: InstitutionalDocument) => {
    if (!category) return true;
    if (d.categoryId !== category) return false;
    if (scope) return !!d.folderId && scope.has(d.folderId);
    if (searching) return true;
    // Documento com pasta que não existe mais (ou de outra categoria) aparece na raiz.
    const own = d.folderId && folders.some((f) => f.id === d.folderId && f.categoryId === d.categoryId) ? d.folderId : "";
    return own === folderId;
  };
  const subfolders =
    category && !searching
      ? folders.filter((f) => f.categoryId === category && (f.parentId ?? "") === folderId).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      : [];
  const folderCount = (id: string) => {
    const tree = folderSubtree(folders, id);
    return base.filter((d) => d.folderId && tree.has(d.folderId)).length;
  };
  const place = (d: InstitutionalDocument) => {
    const path = d.folderId ? folderLabel(folders, d.folderId) : "";
    return path ? `${catName(d.categoryId)} / ${path}` : catName(d.categoryId);
  };
  const rows = base
    .filter(inPlace)
    .filter((d) => !dep || d.departmentId === dep)
    .filter((d) => matchesQuery(query, d.name, d.description, place(d), d.versions.at(-1)?.file?.name))
    .sort((a, b) => (sort === "recent" ? b.updatedAt.localeCompare(a.updatedAt) : sort === "oldest" ? a.updatedAt.localeCompare(b.updatedAt) : a.name.localeCompare(b.name)));

  const columns: Column<InstitutionalDocument>[] = [
    {
      key: "name",
      header: "Documento",
      cell: (d) => (
        <div className="flex items-center gap-3">
          <DocIcon doc={d} />
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold">
              <span className="truncate">{d.name}</span>
              {d.sample && <DemoTag />}
            </p>
            <p className="truncate text-[12px] text-fg-subtle">{place(d)}</p>
          </div>
        </div>
      ),
    },
    { key: "dep", header: "Departamento", hideBelow: "lg", cell: (d) => <span className="text-fg-muted">{dir.department(d.departmentId)?.name}</span> },
    {
      key: "author",
      header: "Envio",
      hideBelow: "xl",
      cell: (d) => (
        <div className="max-w-[170px] text-[12.5px] whitespace-nowrap">
          <p className="truncate" title={dir.memberName(d.versions.at(-1)?.uploadedBy)}>
            {dir.memberName(d.versions.at(-1)?.uploadedBy)}
          </p>
          <p className="text-fg-subtle">{formatDate(d.updatedAt)}</p>
        </div>
      ),
    },
    { key: "version", header: "Versão", hideBelow: "lg", cell: (d) => <span className="font-mono text-[12.5px] text-fg-muted">v{d.versions.length}</span> },
    { key: "access", header: "Visibilidade", hideBelow: "xl", cell: (d) => <span className="line-clamp-2 text-[12.5px] text-fg-muted">{describeAudience(d.access, dir)}</span> },
    {
      key: "status",
      header: "Situação",
      cell: (d) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge meta={DOCUMENT_STATUS[d.status]} />
          <span className="hidden lg:inline">
            <OwnershipBadge record={d} />
          </span>
        </div>
      ),
    },
  ];

  const counts = (id: string) => base.filter((d) => d.categoryId === id).length;

  // Filtros montados uma vez: no computador ficam numa barra; no celular, na folha de filtros.
  const statusChips = (
    <FilterChips
      ariaLabel="Situação"
      value={status}
      onChange={setStatus}
      options={[
        { value: "active", label: "Vigentes e em elaboração", count: (data ?? []).filter((d) => d.status !== "archived").length },
        { value: "archived", label: "Arquivados", count: (data ?? []).filter((d) => d.status === "archived").length },
        { value: "all", label: "Todos", count: data?.length ?? 0 },
      ]}
    />
  );
  const viewToggle = (
    <Segmented
      ariaLabel="Visualização"
      value={view}
      onChange={setView}
      options={[
        { value: "cards", label: "Estante", icon: <LayoutGrid /> },
        { value: "list", label: "Lista", icon: <List /> },
      ]}
    />
  );
  const categorySelect = (
    <FilterSelect
      label="Categoria"
      value={category}
      onChange={setCategory}
      options={[{ value: "", label: "Todas as categorias" }, ...(categories ?? []).map((c) => ({ value: c.id, label: c.name }))]}
    />
  );
  const depSelect = (
    <FilterSelect label="Departamento" value={dep} onChange={setDep} options={[{ value: "", label: "Todos os departamentos" }, ...dir.departments.map((d) => ({ value: d.id, label: d.name }))]} />
  );
  const sortSelect = (
    <FilterSelect
      label="Ordenação"
      value={sort}
      onChange={setSort}
      options={[
        { value: "recent", label: "Mais recentes" },
        { value: "oldest", label: "Mais antigos" },
        { value: "name", label: "Nome (A–Z)" },
      ]}
    />
  );
  const searchBox = <SearchInput value={query} onChange={setQuery} placeholder={folderId ? "Buscar nesta pasta" : category ? "Buscar nesta categoria" : "Buscar documento"} className="w-full sm:w-60" />;
  const activeFilters = [status !== "active", !!category, !!dep, sort !== "recent"].filter(Boolean).length;

  return (
    <>
      <PageHeader
        eyebrow="Biblioteca institucional"
        title="Documentos"
        description="Estatuto, atas, relatórios, contratos e materiais da Atlética. Você vê apenas o que foi compartilhado com o seu perfil."
        actions={
          access.can("documents.create") && (
            <>
              {canBatch && (
                <Button variant="secondary" onClick={() => setBatchFiles([])}>
                  <Files /> Enviar vários arquivos
                </Button>
              )}
              <Button variant="primary" className="max-md:hidden" onClick={() => setCreateOpen(true)}>
                <FilePlus2 /> Adicionar documento
              </Button>
            </>
          )
        }
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav aria-label="Categorias" className="hidden lg:block">
          <p className="eyebrow mb-2 px-3">Categorias</p>
          <ul className="space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => setCategory("")}
                className={cn("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px]", !category ? "bg-gold/10 font-medium text-fg" : "text-fg-muted hover:bg-surface")}
              >
                <span className="flex items-center gap-2">
                  <FolderOpen className="size-4" /> Todas
                </span>
                <span className="count text-fg-subtle">
                  <CountUp value={base.length} />
                </span>
              </button>
            </li>
            {categories?.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setCategory(c.id)}
                  aria-pressed={category === c.id}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px]",
                    category === c.id ? "bg-gold/10 font-medium text-fg" : "text-fg-muted hover:bg-surface",
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  <span className={cn("count", counts(c.id) === 0 ? "text-fg-subtle/50" : "text-fg-subtle")}>
                    <CountUp value={counts(c.id)} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {categoriesFailed && (
            <p role="alert" className="mt-2 px-3 text-[12px] text-danger">
              Não foi possível carregar as categorias.{" "}
              <button type="button" onClick={() => refetchCategories()} className="font-semibold underline-offset-2 hover:underline">
                Tentar novamente
              </button>
            </p>
          )}
        </nav>

        <section
          className={cn("relative min-w-0 rounded-xl border border-line bg-surface", dropping && "border-gold/70")}
          // Arquivos soltos sobre a lista abrem o envio de vários arquivos, já na categoria e pasta abertas.
          onDragOver={(e) => {
            if (!canBatch || !e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setDropping(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
          }}
          onDrop={(e) => {
            if (!canBatch) return;
            e.preventDefault();
            setDropping(false);
            const dropped = Array.from(e.dataTransfer.files ?? []);
            if (dropped.length) setBatchFiles(dropped);
          }}
        >
          {dropping && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl bg-gold/[0.06] backdrop-blur-[1px]">
              <p className="flex items-center gap-2 rounded-lg border border-gold/50 bg-surface px-4 py-2.5 text-[13px] font-medium shadow-lg">
                <Upload className="size-4 text-gold-fg" aria-hidden />
                Solte para enviar {currentFolder ? `para a pasta “${currentFolder.name}”` : category ? `para ${catName(category)}` : "os arquivos"}
              </p>
            </div>
          )}
          <div className="space-y-3 border-b border-line px-4 py-3.5 sm:px-5">
            {phone ? (
              <MobileFilters
                search={searchBox}
                active={activeFilters}
                onClear={() => {
                  setStatus("active");
                  setDep("");
                  setSort("recent");
                  if (category) setCategory("");
                }}
                resultLabel={rows.length === 1 ? "Ver 1 documento" : `Ver ${rows.length} documentos`}
              >
                <FilterField label="Situação">{statusChips}</FilterField>
                <FilterField label="Categoria">{categorySelect}</FilterField>
                <FilterField label="Departamento">{depSelect}</FilterField>
                <FilterField label="Ordenação">{sortSelect}</FilterField>
                <FilterField label="Visualização">{viewToggle}</FilterField>
              </MobileFilters>
            ) : (
              <>
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                  {statusChips}
                  {viewToggle}
                </div>
                <div className="flex flex-wrap gap-2">
                  <div className="lg:hidden">{categorySelect}</div>
                  {depSelect}
                  {sortSelect}
                  {searchBox}
                </div>
              </>
            )}
          </div>

          {category && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5 sm:px-5">
              <nav aria-label="Pastas" className="flex min-w-0 flex-wrap items-center gap-1 text-[13px]">
                <button
                  type="button"
                  onClick={() => openFolder(null)}
                  className={cn("rounded-md px-1.5 py-1 hover:bg-surface-2", folderId ? "text-fg-muted" : "font-semibold text-fg")}
                  aria-current={folderId ? undefined : "page"}
                >
                  {catName(category)}
                </button>
                {folderPath(folders, folderId).map((f) => (
                  <span key={f.id} className="flex items-center gap-1">
                    <ChevronRight className="size-3.5 text-fg-subtle" aria-hidden />
                    <button
                      type="button"
                      onClick={() => openFolder(f.id)}
                      className={cn("max-w-[14rem] truncate rounded-md px-1.5 py-1 hover:bg-surface-2", f.id === folderId ? "font-semibold text-fg" : "text-fg-muted")}
                      aria-current={f.id === folderId ? "page" : undefined}
                    >
                      {f.name}
                    </button>
                  </span>
                ))}
              </nav>
              <div className="flex items-center gap-1">
                {currentFolder && access.can("documents.create") && !usesDemoData && (
                  <Button size="sm" variant="secondary" onClick={() => setShareFolder(currentFolder)} aria-label={`Compartilhar a pasta ${currentFolder.name} por link`}>
                    <Share2 /> Compartilhar
                  </Button>
                )}
                {currentFolder && access.ctx && canManageDocumentFolder(access.ctx, currentFolder) && (
                  <>
                    <Button size="icon-sm" variant="ghost" aria-label={`Renomear a pasta ${currentFolder.name}`} onClick={() => setFolderDialog({ mode: "rename", folder: currentFolder })}>
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Apagar a pasta ${currentFolder.name}`}
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: `Apagar a pasta “${currentFolder.name}”?`,
                          description: "Só pastas vazias podem ser apagadas: sem subpastas e sem documentos (inclusive arquivados). Nenhum documento é apagado.",
                          confirmLabel: "Apagar pasta",
                          tone: "danger",
                        });
                        if (!ok) return;
                        const done = await removeFolder.runSafe(currentFolder.id);
                        if (done !== undefined) openFolder(currentFolder.parentId ?? null);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
                {canBatch && (
                  <Button size="sm" variant="secondary" onClick={() => setBatchFiles([])} aria-label={currentFolder ? `Enviar arquivos para a pasta ${currentFolder.name}` : undefined}>
                    <Upload /> Enviar arquivos
                  </Button>
                )}
                {access.can("documents.create") && folderPath(folders, folderId).length < MAX_FOLDER_DEPTH && (
                  <Button size="sm" variant="secondary" onClick={() => setFolderDialog({ mode: "create" })}>
                    <FolderPlus /> Nova pasta
                  </Button>
                )}
              </div>
            </div>
          )}

          {foldersFailed && (
            <p role="alert" className="border-b border-line px-5 py-2 text-[12px] text-danger">
              Não foi possível carregar as pastas.{" "}
              <button type="button" onClick={() => refetchFolders()} className="font-semibold underline-offset-2 hover:underline">
                Tentar novamente
              </button>
            </p>
          )}

          {subfolders.length > 0 && (
            <ul aria-label="Pastas" className="grid gap-2 border-b border-line p-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-3">
              {subfolders.map((f) => {
                const n = folderCount(f.id);
                const inner = folders.filter((x) => x.parentId === f.id).length;
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => openFolder(f.id)}
                      className="flex w-full items-center gap-3 rounded-xl border border-line bg-sunken px-3.5 py-3 text-left transition-colors hover:border-gold/40"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-gold/10 text-gold-fg">
                        <Folder className="size-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{f.name}</span>
                        <span className="block text-[12px] text-fg-subtle">
                          {n === 0 ? "Vazia" : `${n} documento${n > 1 ? "s" : ""}`}
                          {inner > 0 && ` · ${inner} subpasta${inner > 1 ? "s" : ""}`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {isError ? (
            <ErrorState message={errorMessage(error)} onRetry={() => refetch()} />
          ) : view === "list" ? (
            <DataTable
              caption="Documentos"
              rows={rows}
              columns={columns}
              loading={isLoading}
              getRowId={(d) => d.id}
              onRowClick={(d) => router.push(`/documentos/${d.id}`)}
              mobileCard={(d) => (
                <div className="flex items-center gap-3">
                  <DocIcon doc={d} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{d.name}</p>
                    <p className="truncate text-[12px] text-fg-subtle">
                      {place(d)} · v{d.versions.length} · {formatRelative(d.updatedAt)}
                    </p>
                  </div>
                  <StatusBadge meta={DOCUMENT_STATUS[d.status]} />
                </div>
              )}
              empty={
                category && !searching ? (
                  subfolders.length > 0 ? null : (
                    <EmptyState icon={<FolderOpen />} title={folderId ? "Pasta vazia" : "Nenhum documento aqui"} description="Adicione um documento ou crie uma pasta para organizar." />
                  )
                ) : (
                  <EmptyState icon={<FileText />} title="Nenhum documento encontrado" description="Ajuste a busca, a categoria ou os filtros." />
                )
              }
            />
          ) : (
            <div className="rounded-b-xl bg-surface-2/50 p-4 sm:p-5">
              <ShowcaseGrid
                label="Documentos"
                items={rows}
                loading={isLoading}
                getId={(d) => d.id}
                render={(d) => <DocShelfCard doc={d} categoryName={place(d)} />}
                empty={
                  category && !searching ? (
                    subfolders.length > 0 ? null : (
                      <EmptyState icon={<FolderOpen />} title={folderId ? "Pasta vazia" : "Nenhum documento aqui"} description="Adicione um documento ou crie uma pasta para organizar." />
                    )
                  ) : (
                    <EmptyState icon={<FileText />} title="Nenhum documento encontrado" description="Ajuste a busca, a categoria ou os filtros." />
                  )
                }
              />
            </div>
          )}
        </section>
      </div>
      {access.can("documents.create") && <Fab icon={<FilePlus2 />} label="Adicionar" onClick={() => setCreateOpen(true)} />}
      <BatchUploadDialog files={batchFiles} onClose={() => setBatchFiles(null)} defaultCategoryId={category || undefined} defaultFolderId={folderId || undefined} />
      <AddDocumentDialog open={createOpen} onOpenChange={setCreateOpen} defaultCategoryId={category || undefined} defaultFolderId={folderId || undefined} />
      {folderDialog?.mode === "create" && category && (
        <FolderNameDialog
          open
          onOpenChange={(o) => !o && setFolderDialog(null)}
          mode="create"
          categoryId={category}
          parentId={folderId || null}
          where={[catName(category), ...folderPath(folders, folderId).map((f) => f.name)].join(" / ")}
        />
      )}
      {folderDialog?.mode === "rename" && <FolderNameDialog open onOpenChange={(o) => !o && setFolderDialog(null)} mode="rename" folder={folderDialog.folder} />}
      {shareFolder && <ShareFolderDialog open onOpenChange={(o) => !o && setShareFolder(null)} folder={shareFolder} />}
    </>
  );
}
