// LORD IDE — Onboarding Wizard (Phase 10.4)
// First-launch experience configuring model keys, theme, keymap, and workspace.
// Inspired by Zed onboarding / Void onboarding services.

export interface OnboardingState {
  completed: boolean;
  step: OnboardingStep;
  theme: string;
  selectedModelProvider: 'anthropic' | 'openai' | 'ollama' | 'deepseek' | 'byoa';
  apiKeys: Record<string, string>;
  keymapPreset: 'default' | 'vim' | 'emacs';
  workspacePath?: string;
  telemetryOptIn: boolean;
}

export type OnboardingStep =
  | 'welcome'
  | 'theme-selection'
  | 'model-keys'
  | 'keymap'
  | 'workspace'
  | 'completion';

export class OnboardingWizardManager {
  private state: OnboardingState;
  private listeners = new Set<(state: OnboardingState) => void>();

  constructor(initialState?: Partial<OnboardingState>) {
    this.state = {
      completed: false,
      step: 'welcome',
      theme: 'lord-dark',
      selectedModelProvider: 'anthropic',
      apiKeys: {},
      keymapPreset: 'default',
      telemetryOptIn: false,
      ...initialState,
    };
  }

  public getState(): OnboardingState {
    return { ...this.state };
  }

  public isComplete(): boolean {
    return this.state.completed;
  }

  public setStep(step: OnboardingStep): void {
    this.state.step = step;
    this.notify();
  }

  public setTheme(theme: string): void {
    this.state.theme = theme;
    this.notify();
  }

  public setModelProvider(provider: OnboardingState['selectedModelProvider']): void {
    this.state.selectedModelProvider = provider;
    this.notify();
  }

  public setApiKey(provider: string, key: string): void {
    this.state.apiKeys[provider] = key;
    this.notify();
  }

  public setKeymap(preset: OnboardingState['keymapPreset']): void {
    this.state.keymapPreset = preset;
    this.notify();
  }

  public setWorkspace(workspacePath: string): void {
    this.state.workspacePath = workspacePath;
    this.notify();
  }

  public setTelemetryOptIn(optIn: boolean): void {
    this.state.telemetryOptIn = optIn;
    this.notify();
  }

  public nextStep(): OnboardingStep {
    const steps: OnboardingStep[] = [
      'welcome',
      'theme-selection',
      'model-keys',
      'keymap',
      'workspace',
      'completion',
    ];
    const currentIndex = steps.indexOf(this.state.step);
    if (currentIndex < steps.length - 1) {
      this.state.step = steps[currentIndex + 1]!;
      if (this.state.step === 'completion') {
        this.state.completed = true;
      }
      this.notify();
    }
    return this.state.step;
  }

  public prevStep(): OnboardingStep {
    const steps: OnboardingStep[] = [
      'welcome',
      'theme-selection',
      'model-keys',
      'keymap',
      'workspace',
      'completion',
    ];
    const currentIndex = steps.indexOf(this.state.step);
    if (currentIndex > 0) {
      this.state.step = steps[currentIndex - 1]!;
      this.notify();
    }
    return this.state.step;
  }

  public finish(): OnboardingState {
    this.state.completed = true;
    this.state.step = 'completion';
    this.notify();
    return this.getState();
  }

  public subscribe(listener: (state: OnboardingState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.getState());
    }
  }
}
