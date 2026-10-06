import { Navbar } from '../components/Navbar';
import { Hero } from '../components/sections/Hero';
import { Features } from '../components/sections/Features';
import { AgentShowcase } from '../components/sections/AgentShowcase';
import { MCPSection } from '../components/sections/MCPSection';
import { TestingSection } from '../components/sections/TestingSection';
import { DownloadSection } from '../components/sections/DownloadSection';
import { ComparisonTable } from '../components/sections/ComparisonTable';
import { InteractiveAgentDemo } from '../components/sections/InteractiveAgentDemo';
import { Footer } from '../components/Footer';

export default function HomePage() {
  return (
    <main className="min-h-screen">
      <Navbar />
      <Hero />
      <Features />
      <AgentShowcase />
      <InteractiveAgentDemo />
      <MCPSection />
      <TestingSection />
      <ComparisonTable />
      <DownloadSection />
      <Footer />
    </main>
  );
}
