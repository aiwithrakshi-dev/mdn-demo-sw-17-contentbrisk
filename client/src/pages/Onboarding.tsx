import { FullPageLoader, LoadingButton, Wordmark } from "@/components/app/common";
import { BrandFields, draftToInput, emptyBrand } from "@/components/app/BrandFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errMsg, useSession } from "@/lib/session";
import { loginUrlFor } from "@/lib/token";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const STEPS = ["Create your brand", "Add a niche", "You're on air"];

export default function Onboarding() {
  const { user, workspace, loading } = useSession();
  const [, navigate] = useLocation();
  const [step, setStep] = React.useState(0);
  const [studio, setStudio] = React.useState("");
  const [brand, setBrand] = React.useState(emptyBrand());
  const [niche, setNiche] = React.useState({ name: "", instructions: "" });
  const [errors, setErrors] = React.useState<Record<string, string | null>>({});
  const utils = trpc.useUtils();
  const complete = trpc.auth.completeOnboarding.useMutation();

  React.useEffect(() => {
    if (loading) return;
    if (!user) window.location.replace(loginUrlFor("/onboarding"));
    else if (workspace && step < 2) navigate("/dashboard");
  }, [loading, user, workspace, navigate, step]);

  React.useEffect(() => {
    if (user && !studio) setStudio(`${user.name.split(" ")[0]}'s Studio`);
  }, [user, studio]);

  if (loading || !user) return <FullPageLoader />;

  const next1 = () => {
    const e = {
      studio: studio.trim().length < 2 ? "Name your studio" : null,
      name: brand.name.trim().length < 2 ? "Brand name is required" : null,
    };
    setErrors(e);
    if (!e.studio && !e.name) setStep(1);
  };

  const finish = async () => {
    const e = { niche: niche.name.trim().length < 2 ? "Niche name is required" : null };
    setErrors(e);
    if (e.niche) return;
    try {
      await complete.mutateAsync({ workspaceName: studio.trim(), brand: draftToInput({ ...brand, name: brand.name.trim() }), niche: { name: niche.name.trim(), instructions: niche.instructions.trim() || undefined } });
      setStep(2);
      toast.success("Your studio is ready");
      await utils.invalidate();
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div className="grid-bg min-h-screen">
      <div className="mx-auto max-w-2xl px-5 py-10">
        <Wordmark />
        <div className="mt-10 flex items-center gap-2">
          {STEPS.map((s, i) => (
            <React.Fragment key={s}>
              <div className={cn("flex items-center gap-2 text-xs font-semibold", i <= step ? "text-foreground" : "text-muted-foreground")}>
                <span className={cn("grid h-6 w-6 place-items-center rounded-full border text-[11px]", i < step ? "border-tally bg-tally text-white" : i === step ? "border-tally text-tally" : "border-white/15")}>
                  {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="hidden sm:inline">{s}</span>
              </div>
              {i < STEPS.length - 1 && <span className="h-px flex-1 bg-white/10" />}
            </React.Fragment>
          ))}
        </div>

        <div className="surface mt-8 p-6 md:p-8">
          {step === 0 && (
            <>
              <h1 className="text-2xl font-extrabold">Create your first brand</h1>
              <p className="mt-1 text-sm text-muted-foreground">The brand profile steers every AI step. You can finish it later — Trending unlocks at 100%.</p>
              <div className="mt-6 space-y-1.5">
                <Label htmlFor="studio" className="text-[12.5px] font-semibold text-zinc-300">Studio name</Label>
                <Input id="studio" value={studio} onChange={e => setStudio(e.target.value)} className={cn(errors.studio && "border-red-500/60")} />
                {errors.studio && <p className="text-xs text-red-400">{errors.studio}</p>}
              </div>
              <div className="mt-5">
                <BrandFields value={brand} onChange={setBrand} nameError={errors.name} />
              </div>
              <div className="mt-8 flex justify-end">
                <Button onClick={next1}>Continue <ArrowRight className="h-4 w-4" /></Button>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h1 className="text-2xl font-extrabold">Add a niche</h1>
              <p className="mt-1 text-sm text-muted-foreground">A niche focuses trend research. Its instructions are saved and sent to the AI every time.</p>
              <div className="mt-6 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="niche" className="text-[12.5px] font-semibold text-zinc-300">Niche name</Label>
                  <Input id="niche" value={niche.name} onChange={e => setNiche(n => ({ ...n, name: e.target.value }))} placeholder="AI tools in Kannada" className={cn(errors.niche && "border-red-500/60")} />
                  {errors.niche && <p className="text-xs text-red-400">{errors.niche}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="instructions" className="text-[12.5px] font-semibold text-zinc-300">AI instructions</Label>
                  <Textarea id="instructions" rows={5} value={niche.instructions} onChange={e => setNiche(n => ({ ...n, instructions: e.target.value }))} placeholder="Focus on free AI tools with a visual demo. Avoid crypto tips. Prefer launches from the last 7 days." />
                </div>
              </div>
              <div className="mt-8 flex justify-between">
                <Button variant="ghost" onClick={() => setStep(0)}><ArrowLeft className="h-4 w-4" /> Back</Button>
                <LoadingButton loading={complete.isPending} onClick={() => void finish()}>Create studio <ArrowRight className="h-4 w-4" /></LoadingButton>
              </div>
            </>
          )}
          {step === 2 && (
            <div className="py-6 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-tally/15"><Check className="h-7 w-7 text-tally" /></div>
              <h1 className="mt-5 text-2xl font-extrabold">You're on air</h1>
              <p className="mt-2 text-sm text-muted-foreground">{brand.name} and the “{niche.name}” niche are ready.</p>
              <Button className="mt-8" onClick={() => navigate("/dashboard")}>Go to Dashboard <ArrowRight className="h-4 w-4" /></Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
