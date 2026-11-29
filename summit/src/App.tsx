import { FlowProvider } from "./flow";
import { SummitProvider } from "./store";
import { Faq } from "./components/Faq";
import { FlowDialog } from "./components/FlowDialog";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { Partners } from "./components/Partners";
import { Passes } from "./components/Passes";
import { PreviewPanel } from "./components/PreviewPanel";
import { Programme } from "./components/Programme";
import { ProgrammeShowcase } from "./components/ProgrammeShowcase";
import { Speakers } from "./components/Speakers";
import { Thesis } from "./components/Thesis";
import { Toasts } from "./components/Toasts";

export default function App() {
  return (
    <SummitProvider>
      <FlowProvider>
        <div className="flex min-h-screen flex-col bg-white">
          <Header />
          <div className="flex flex-1 flex-col">
            <main>
              <Hero />
              <Thesis />
              <ProgrammeShowcase />
              <Programme />
              <Passes />
              <Speakers />
              <Partners />
              <Faq />
            </main>
            <Footer />
          </div>
          <FlowDialog />
          <Toasts />
          <PreviewPanel />
        </div>
      </FlowProvider>
    </SummitProvider>
  );
}
