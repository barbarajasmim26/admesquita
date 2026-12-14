import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Camera, Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { listProperties } from "@/lib/api/crm.functions";
import { documentSelectionError } from "@/lib/document-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Photo = { name: string; url: string };
const empty = () => ({ name: "", cpf: "", rg: "", phone: "", email: "", propertyId: "", houseNumber: "", rentAmount: "", dueDay: "10", startDate: new Date().toISOString().slice(0, 10) });

export function TenantDocumentDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: properties = [] } = useQuery({ queryKey: ["properties"], queryFn: () => listProperties(), enabled: open });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [consent, setConsent] = useState(false);
  const [fields, setFields] = useState(empty);
  const [warnings, setWarnings] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function choose(files: FileList | null) {
    if (!files) return;
    setError("");
    const selected = Array.from(files);
    const selectionError = documentSelectionError(selected, photos.length);
    if (selectionError) { setError(selectionError); return; }
    try {
      const next = await Promise.all(selected.map(file => new Promise<Photo>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, url: String(reader.result) });
        reader.onerror = reject;
        reader.readAsDataURL(file);
      })));
      setPhotos(old => [...old, ...next]);
    } catch { setError("Não foi possível abrir essa foto."); }
  }

  async function invoke(body: unknown) {
    const { data, error: invokeError } = await supabase.functions.invoke("tenant-document", { body });
    if (invokeError) {
      let message = "Não foi possível concluir. Confira sua sessão e tente novamente.";
      try { message = (await invokeError.context?.json())?.error ?? message; } catch {}
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function read() {
    setBusy(true); setError("");
    try {
      const data = await invoke({ images: photos.map(photo => photo.url), consent });
      const extracted = data.extracted;
      setFields(old => ({ ...old, name: extracted.name ?? "", cpf: extracted.cpf ?? "", rg: extracted.rg ?? "", phone: extracted.phone ?? "", email: extracted.email ?? "" }));
      setWarnings(extracted.warnings ?? "");
      setReview(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Erro na leitura."); }
    finally { setBusy(false); }
  }

  async function save() {
    setBusy(true); setError("");
    try {
      const data = await invoke({ action: "save", data: { ...fields, rentAmount: Number(fields.rentAmount), dueDay: Number(fields.dueDay), confirmed: true } });
      setSaved(data.tenant); setPhotos([]);
      await qc.invalidateQueries();
    } catch (e) { setError(e instanceof Error ? e.message : "Erro ao cadastrar."); }
    finally { setBusy(false); }
  }

  const field = (key: keyof typeof fields, label: string, type = "text") => (
    <div className="space-y-1"><Label htmlFor={`doc-${key}`}>{label}</Label><Input id={`doc-${key}`} type={type} value={fields[key]} disabled={busy} onChange={e => setFields(old => ({ ...old, [key]: e.target.value }))} /></div>
  );
  return (
    <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Cadastrar por foto do documento</DialogTitle><DialogDescription>Envie frente e verso do RG ou CNH. O assistente preenche os dados; você confere e informa a locação.</DialogDescription></DialogHeader>
        {saved ? <div className="space-y-4"><p role="status">{saved.name} cadastrado com contrato ativo.</p><Button asChild><Link to="/inquilinos/$id" params={{ id: saved.id }} onClick={onClose}>Abrir perfil do inquilino</Link></Button></div> : <>
          {!review ? <div className="space-y-4">
            <input ref={fileRef} aria-label="Fotos do documento" className="hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { choose(e.target.files); e.target.value = ""; }} />
            <Button variant="outline" className="gap-2" disabled={busy || photos.length === 2} onClick={() => fileRef.current?.click()}><Camera className="size-4" />Adicionar foto do documento</Button>
            <p className="text-xs text-muted-foreground">Até duas fotos, 5 MB cada. No celular você pode escolher uma foto ou usar a câmera.</p>
            <div className="grid grid-cols-2 gap-3">{photos.map((photo, i) => <div key={photo.name + i} className="border rounded-lg p-2 space-y-2"><img src={photo.url} alt={`Documento ${i + 1}`} className="h-40 w-full object-contain" /><p className="text-xs truncate">{photo.name}</p><Button size="sm" variant="ghost" disabled={busy} onClick={() => setPhotos(old => old.filter((_, index) => index !== i))}><X className="size-3 mr-1" />Remover foto {i + 1}</Button></div>)}</div>
            <div className="flex items-start gap-2"><Checkbox id="document-consent" checked={consent} disabled={busy} onCheckedChange={value => setConsent(value === true)} /><Label htmlFor="document-consent" className="text-sm leading-5">Autorizo enviar estas fotos à IA da Lovable para ler os dados. As fotos não serão salvas no histórico nem publicadas.</Label></div>
            <Button disabled={!photos.length || !consent || busy} onClick={read}>{busy ? <><Loader2 className="size-4 mr-2 animate-spin" />Lendo documento…</> : "Ler e preencher cadastro"}</Button>
          </div> : <div className="space-y-4">
            <p className="text-sm">Confira especialmente CPF e RG. Campos não legíveis ficam vazios; nenhuma cobrança é criada.</p>
            {warnings && <p role="status" className="text-sm border rounded-lg p-3">{warnings}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {field("name", "Nome completo *")}{field("cpf", "CPF *")}{field("rg", "RG")}{field("phone", "Telefone")}{field("email", "Email", "email")}
              <div className="space-y-1"><Label htmlFor="doc-property">Imóvel *</Label><Select value={fields.propertyId} disabled={busy} onValueChange={propertyId => setFields(old => ({ ...old, propertyId }))}><SelectTrigger id="doc-property"><SelectValue placeholder="Escolha o imóvel" /></SelectTrigger><SelectContent>{properties.map((property: { id: string; name: string }) => <SelectItem key={property.id} value={property.id}>{property.name}</SelectItem>)}</SelectContent></Select></div>
              {field("houseNumber", "Casa nº")}{field("rentAmount", "Aluguel (R$) *", "number")}{field("dueDay", "Dia de vencimento *", "number")}{field("startDate", "Início da locação *", "date")}
            </div>
            <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => setReview(false)}>Trocar fotos</Button><Button disabled={busy || !fields.name.trim() || !fields.cpf.trim() || !fields.propertyId || Number(fields.rentAmount) <= 0} onClick={save}>{busy ? <><Loader2 className="size-4 mr-2 animate-spin" />Cadastrando…</> : "Confirmar e cadastrar inquilino"}</Button></div>
          </div>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </>}
      </DialogContent>
    </Dialog>
  );
}