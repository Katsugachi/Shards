/**
 * Shards — split a file or secret into pieces, any k of which rebuild it.
 * Everything happens in this page; there is no server.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/expressive/button";
import { Morphing } from "@/components/expressive/morphing";
import { SnackbarProvider, useSnackbar } from "@/components/expressive/snackbar";
import { Tab, Tabs, TabsList, TabsPanel } from "@/components/expressive/tabs";
import { downloadRecoveryTool } from "@/lib/shards/download";
import { Icon } from "./components/Glyphs";
import { HowItWorks } from "./components/HowItWorks";
import { RecoverView, recoverStage, useRecovery } from "./components/RecoverView";
import { ShardStage } from "./components/ShardStage";
import { SplitView, type SplitState, initialSplit, splitStage } from "./components/SplitView";

/** Set on <html> in the downloaded copy: it only recovers. */
const isRecoveryTool = document.documentElement.hasAttribute("data-recovery");
/** A page opened from disk already is its own offline copy (and can't fetch itself). */
const canSaveCopy = !isRecoveryTool && window.location.protocol !== "file:";

export default function App() {
  return (
    <SnackbarProvider>
      <Shards />
    </SnackbarProvider>
  );
}

function Shards() {
  const [tab, setTab] = useState<"split" | "recover">(isRecoveryTool ? "recover" : "split");
  const [split, setSplit] = useState<SplitState>(initialSplit);
  const recovery = useRecovery();
  const snackbar = useSnackbar();

  const stage = tab === "split" ? splitStage(split) : recoverStage(recovery);

  // On narrow screens the stage sits above the controls, so scroll it into view
  // when something worth watching starts.
  const stageRef = useRef<HTMLElement>(null);
  const filledCount = stage.filled?.length ?? 0;
  const showtime = stage.mode === "busy" || stage.mode === "split" || stage.mode === "whole";
  useEffect(() => {
    if ((showtime || filledCount > 0) && window.matchMedia("(max-width: 1023px)").matches) {
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [showtime, filledCount]);

  async function saveRecoveryTool() {
    try {
      await downloadRecoveryTool();
      snackbar.show({ message: "Saved. Keep shards-recovery.html with your shards.", closable: true });
    } catch (reason) {
      snackbar.show({ message: reason instanceof Error ? reason.message : "Couldn’t save the recovery tool." });
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[96rem] flex-col px-5 sm:px-8 lg:px-12 xl:px-20">
      <header className="flex items-center justify-between gap-2 py-4">
        <h1 className="text-[1.75rem] font-bold tracking-tight text-primary">
          {/* The clover melts into the wordmark once, on arrival. */}
          <Morphing shape="clover-4" word="Shards" show="word" />
        </h1>
        <HowItWorks />
      </header>

      <main className="grid flex-1 content-start items-start gap-6 py-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:content-center lg:gap-12 lg:py-4 xl:gap-16">
        <section ref={stageRef} className="flex scroll-mt-4 flex-col items-center gap-3 lg:sticky lg:top-6 lg:min-h-[min(44rem,calc(100dvh-13rem))] lg:justify-center">
          <ShardStage {...stage} />
          <p className="text-center text-body-medium text-on-surface-variant lg:text-body-large">
            {tab === "split" ? "Break it apart. No single piece tells anything." : "Bring the pieces back together."}
          </p>
        </section>

        <section className="mx-auto w-full max-w-md lg:flex lg:min-h-[min(44rem,calc(100dvh-13rem))] lg:max-w-3xl lg:flex-col lg:p-10">
          {isRecoveryTool ? (
            <RecoverView recovery={recovery} />
          ) : (
            <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)} className="lg:flex lg:flex-1 lg:flex-col">
              <TabsList variant="segmented" aria-label="Mode" className="mb-5 w-full lg:mb-8 [&>button]:flex-1">
                <Tab value="split">Split</Tab>
                <Tab value="recover">Recover</Tab>
              </TabsList>
              {/* Both stay mounted so nothing is lost when switching. */}
              <TabsPanel value="split" keepMounted className="data-[hidden]:hidden lg:flex lg:flex-1 lg:flex-col lg:data-[hidden]:hidden">
                <SplitView state={split} update={(patch) => setSplit((s) => ({ ...s, ...patch }))} />
              </TabsPanel>
              <TabsPanel value="recover" keepMounted className="data-[hidden]:hidden lg:flex lg:flex-1 lg:flex-col lg:data-[hidden]:hidden">
                <RecoverView recovery={recovery} />
              </TabsPanel>
            </Tabs>
          )}
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-2 py-5 text-body-small text-on-surface-variant">
        <span>{isRecoveryTool ? "Offline recovery tool." : ""}</span>
        {canSaveCopy && (
          <Button variant="outlined" size="xs" icon={<Icon name="download" />} onClick={saveRecoveryTool}>
            Offline recovery tool
          </Button>
        )}
      </footer>
    </div>
  );
}
