import Header from "./components/Header";
import Hero from "./components/Hero";
import ExhibitionIntro from "./components/ExhibitionIntro";
import EnterExhibition from "./components/EnterExhibition";
import Discover from "./components/Discover";
import SplitPanels from "./components/SplitPanels";
import Footer from "./components/Footer";

export default function App() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <Header />
      <div className="flex flex-1 flex-col">
        <main>
          <Hero />
          <ExhibitionIntro />
          <EnterExhibition />
          <Discover />
          <SplitPanels />
        </main>
        <Footer />
      </div>
    </div>
  );
}
