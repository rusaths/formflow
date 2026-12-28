import { useAppStore } from '../../store/AppStoreContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';

export function SettingsPage() {
  const { settings, updateSettings } = useAppStore();

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        subtitle="Configure OCR adapters, AI extraction providers, communication mode, and data retention."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">OCR & AI Extraction</h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Handwriting OCR Provider
            </label>
            <select
              value={settings.ocrProvider}
              onChange={(e) =>
                updateSettings({
                  ocrProvider: e.target.value as typeof settings.ocrProvider
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="local-stub">Local Development Stub</option>
              <option value="google-vision">Google Cloud Vision (Handwriting)</option>
              <option value="azure-document-intelligence">Azure Document Intelligence</option>
              <option value="aws-textract">AWS Textract</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              AI Field Extraction Provider
            </label>
            <select
              value={settings.aiProvider}
              onChange={(e) =>
                updateSettings({
                  aiProvider: e.target.value as typeof settings.aiProvider
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="local-rule">Local Rule Engine (Offline)</option>
              <option value="gemini">Google Gemini Structured Extraction</option>
              <option value="openai">OpenAI Structured Extraction</option>
            </select>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 pt-1">
            <input
              type="checkbox"
              checked={settings.institutionalConsent}
              onChange={(e) => updateSettings({ institutionalConsent: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-forest-900 focus:ring-forest-700"
            />
            <span>
              Institutional permission confirmed for sending student OCR text to external cloud AI
              services. API keys remain server-side only.
            </span>
          </label>
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Communication & Privacy</h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mobile-to-Desktop Transport
            </label>
            <select
              value={settings.communicationMode}
              onChange={(e) =>
                updateSettings({
                  communicationMode: e.target.value as typeof settings.communicationMode
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="lan">Same Wi-Fi (Local Network)</option>
              <option value="relay">Authenticated Internet Relay</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Local Document Retention (Days)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={settings.retentionDays}
              onChange={(e) =>
                updateSettings({ retentionDays: Math.max(1, Number(e.target.value) || 30) })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={settings.autoDetectDocument}
              onChange={(e) => updateSettings({ autoDetectDocument: e.target.checked })}
              className="rounded border-slate-300 text-forest-900 focus:ring-forest-700"
            />
            <span>Enable automatic document boundary detection in mobile scanner</span>
          </label>
        </Card>
      </div>
    </div>
  );
}
