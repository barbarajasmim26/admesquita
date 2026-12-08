import { useEffect, useState } from "react";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { brl, calcLateFee, daysLate, formatDateBR } from "@/lib/finance";
import { effectiveDueDate } from "@/lib/payment-summary";
import type { LateRentSeed } from "@/lib/late-rent";

type Fields = { amount: string; due: string; paid: string; fee: string; interest: string; cycle: string };

const today = () => new Date().toISOString().slice(0, 10);

function fieldsFrom(seed?: LateRentSeed): Fields {
  return {
    amount: seed?.amount ? String(seed.amount) : "",
    due: seed?.dueDate ?? today(),
    paid: today(),
    fee: seed ? String(seed.lateFeePercent) : "0",
    interest: seed ? String(seed.interestPercent) : "0",
    cycle: seed?.cycle === "antecipado" ? "antecipado" : "postecipado",
  };
}

export function LateRentCalculator({
  seed,
  trigger,
}: {
  seed?: LateRentSeed;
  trigger?: React.ReactNode | null;
}) {
  const [fields, setFields] = useState<Fields>(() => fieldsFrom(seed));

  useEffect(() => {
    setFields(fieldsFrom(seed));
  }, [seed?.tenantName, seed?.amount, seed?.dueDate, seed?.cycle, seed?.lateFeePercent, seed?.interestPercent]);

  const set = (key: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFields(prev => ({ ...prev, [key]: e.target.value }));

  const valid = Number(fields.amount) > 0 && Number.isFinite(Number(fields.amount)) && !!fields.due && !!fields.paid && Number(fields.fee) >= 0 && Number(fields.interest) >= 0;
  const deadline = fields.due ? effectiveDueDate(fields.due, fields.cycle) : "";
  const result = valid ? calcLateFee(Number(fields.amount), deadline, fields.paid, Number(fields.fee), Number(fields.interest)) : null;
  const days = valid ? daysLate(deadline, new Date(fields.paid + "T12:00:00")) : 0;

  const defaultTrigger = <Button variant="outline" className="gap-2"><Calculator className="size-4" />Calculadora de atraso</Button>;

  return (
    <Dialog>
      {trigger === null ? null : <DialogTrigger asChild>{trigger ?? defaultTrigger}</DialogTrigger>}
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Calculadora de aluguel atrasado</DialogTitle>
          <DialogDescription>
            {seed?.tenantName ? `Simulação para ${seed.tenantName}` : "Simulação — nada é alterado no sistema"}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 space-y-1"><Label htmlFor="calc-rent">Valor do aluguel (R$)</Label><Input id="calc-rent" type="number" min="0" step="0.01" placeholder="0,00" value={fields.amount} onChange={set("amount")} /></div>
          <div className="space-y-1"><Label htmlFor="calc-due">Vencimento original</Label><Input id="calc-due" type="date" value={fields.due} onChange={set("due")} /></div>
          <div className="space-y-1"><Label htmlFor="calc-paid">Data do pagamento</Label><Input id="calc-paid" type="date" value={fields.paid} onChange={set("paid")} /></div>
          <div className="sm:col-span-2 space-y-1"><Label htmlFor="calc-cycle">Ciclo do aluguel</Label>
            <Select value={fields.cycle} onValueChange={cycle => setFields(prev => ({ ...prev, cycle }))}><SelectTrigger id="calc-cycle"><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="postecipado">Mora e paga — sem tolerância</SelectItem>
              <SelectItem value="antecipado">Paga e mora — tolerância de 1 mês</SelectItem>
            </SelectContent></Select>
          </div>
          <div className="space-y-1"><Label htmlFor="calc-fee">Multa única (%)</Label><Input id="calc-fee" type="number" min="0" step="0.01" value={fields.fee} onChange={set("fee")} /></div>
          <div className="space-y-1"><Label htmlFor="calc-interest">Juros mensais (%)</Label><Input id="calc-interest" type="number" min="0" step="0.01" value={fields.interest} onChange={set("interest")} /></div>
        </div>
        <div aria-live="polite" className="border-t pt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3"><span className="text-muted-foreground">Prazo final</span><span>{formatDateBR(deadline)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-muted-foreground">Dias de atraso</span><strong>{days}</strong></div>
          <div className="flex justify-between gap-3"><span className="text-muted-foreground">Multa</span><span>{brl(result?.multa)}</span></div>
          <div className="flex justify-between gap-3"><span className="text-muted-foreground">Juros simples — proporcional a 30 dias</span><span className="shrink-0">{brl(result?.juros)}</span></div>
          <div className="flex justify-between gap-3 border-t pt-3 font-semibold"><span>Total atualizado</span><span className="text-primary text-xl">{result ? brl(result.total) : "—"}</span></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
