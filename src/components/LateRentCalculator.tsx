import { useState } from "react";
import { Calculator } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { brl, calcLateFee, daysLate, formatDateBR } from "@/lib/finance";
import { effectiveDueDate } from "@/lib/payment-summary";

export function LateRentCalculator() {
  const today = new Date().toISOString().slice(0, 10);
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState(today);
  const [paid, setPaid] = useState(today);
  const [fee, setFee] = useState("0");
  const [interest, setInterest] = useState("0");
  const [cycle, setCycle] = useState("postecipado");
  const valid = Number(amount) > 0 && Number.isFinite(Number(amount)) && !!due && !!paid && Number(fee) >= 0 && Number(interest) >= 0;
  const deadline = due ? effectiveDueDate(due, cycle) : "";
  const result = valid ? calcLateFee(Number(amount), deadline, paid, Number(fee), Number(interest)) : null;
  const days = valid ? daysLate(deadline, new Date(paid + "T12:00:00")) : 0;

  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline" className="gap-2"><Calculator className="size-4" />Calculadora de atraso</Button></DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Calculadora de aluguel atrasado</DialogTitle>
          <DialogDescription>Simulação</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 space-y-1"><Label htmlFor="calc-rent">Valor do aluguel (R$)</Label><Input id="calc-rent" type="number" min="0" step="0.01" placeholder="0,00" value={amount} onChange={e => setAmount(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="calc-due">Vencimento original</Label><Input id="calc-due" type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="calc-paid">Data do pagamento</Label><Input id="calc-paid" type="date" value={paid} onChange={e => setPaid(e.target.value)} /></div>
          <div className="sm:col-span-2 space-y-1"><Label htmlFor="calc-cycle">Ciclo do aluguel</Label>
            <Select value={cycle} onValueChange={setCycle}><SelectTrigger id="calc-cycle"><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="postecipado">Mora e paga — sem tolerância</SelectItem>
              <SelectItem value="antecipado">Paga e mora — tolerância de 1 mês</SelectItem>
            </SelectContent></Select>
          </div>
          <div className="space-y-1"><Label htmlFor="calc-fee">Multa única (%)</Label><Input id="calc-fee" type="number" min="0" step="0.01" value={fee} onChange={e => setFee(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="calc-interest">Juros mensais (%)</Label><Input id="calc-interest" type="number" min="0" step="0.01" value={interest} onChange={e => setInterest(e.target.value)} /></div>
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