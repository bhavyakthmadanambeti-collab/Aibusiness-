import React, { useEffect, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatShortDate } from '../types/vyapaar.ts';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const QUICK_PROMPTS = [
  'Summarize my current revenue and order performance.',
  'Identify low-stock products and recommend reorder priorities.',
  'Suggest ways to increase repeat orders from VIP customers.',
  'Recommend bundled product promotions for the upcoming festive season.',
];

export const AssistantPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Namaste. I am connected to your live VyapaarOS catalog, stock ledger, and order records. Ask any question about sales performance, restocking, or marketing.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Marketing & Catalog Copy Studio
  const [copyMode, setCopyMode] = useState<
    'product_description' | 'marketing_whatsapp' | 'marketing_instagram' | 'business_summary'
  >('marketing_whatsapp');
  const [productName, setProductName] = useState('');
  const [priceInr, setPriceInr] = useState('');
  const [generatedCopy, setGeneratedCopy] = useState('');
  const [copyBusy, setCopyBusy] = useState(false);

  const sendMessage = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query || sending) return;
    setError('');
    const nextHistory = [...messages, { role: 'user' as const, text: query }];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setSending(true);
    try {
      const resp = await apiFetch<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: query,
          history: messages.slice(-8),
        }),
      });
      setMessages([...nextHistory, { role: 'assistant', text: resp.reply }]);
    } catch (err: any) {
      setError(err.message || 'AI Business Assistant could not respond.');
    } finally {
      setSending(false);
    }
  };

  const handleGenerateCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    setCopyBusy(true);
    setError('');
    try {
      const resp = await apiFetch<{ content: string }>('/api/ai/generate-copy', {
        method: 'POST',
        body: JSON.stringify({
          mode: copyMode,
          productName: productName || undefined,
          priceInr: priceInr ? Number(priceInr) : undefined,
        }),
      });
      setGeneratedCopy(resp.content);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCopyBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold">AI Business Assistant</h1>
        <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
          Live sales analysis, low-stock diagnostics, product recommendations, and marketing copywriting.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Advisor Chat */}
        <div className="lg:col-span-7 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl flex flex-col h-[560px]">
          <div className="p-4 border-b border-[#E6DDD5] dark:border-[#2E2328] flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#E6DDD5] dark:border-[#34262B] hover:border-[#681B32] text-left cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#681B32] text-white'
                      : 'bg-[#F6F1EA] dark:bg-[#23191D] text-[#1C1618] dark:text-[#F6F1EC]'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="text-xs text-[#6B5B61] dark:text-[#B7A6AC]">Analyzing live workspace data...</div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="p-4 border-t border-[#E6DDD5] dark:border-[#2E2328] flex items-center gap-3"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about sales, margins, restocking, or customer strategy..."
              className="flex-1 px-3.5 py-2.5 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11] focus:outline-none focus:border-[#681B32]"
            />
            <button
              disabled={sending || !input.trim()}
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </form>
        </div>

        {/* Copy & Marketing Generator */}
        <div className="lg:col-span-5 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6 flex flex-col justify-between">
          <form onSubmit={handleGenerateCopy} className="space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#681B32] dark:text-[#F3B7C7]" />
              <h2 className="text-base font-semibold">Content & Catalog Studio</h2>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Content Type</label>
              <select
                value={copyMode}
                onChange={(e) => setCopyMode(e.target.value as any)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              >
                <option value="marketing_whatsapp">WhatsApp Broadcast (Opt-in)</option>
                <option value="product_description">Product Catalog Description</option>
                <option value="marketing_instagram">Instagram Showcase Caption</option>
                <option value="business_summary">Executive Weekly Action Plan</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Product or Campaign Focus</label>
              <input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g., 22K Kundan Festive Collection"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Featured Price (INR, Optional)</label>
              <input
                type="number"
                min="0"
                value={priceInr}
                onChange={(e) => setPriceInr(e.target.value)}
                placeholder="148500"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>

            <button
              disabled={copyBusy}
              type="submit"
              className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 cursor-pointer"
            >
              {copyBusy ? 'Generating...' : 'Generate Copy'}
            </button>
          </form>

          {generatedCopy && (
            <div className="mt-5 pt-4 border-t border-[#E6DDD5] dark:border-[#2E2328]">
              <div className="text-xs font-medium text-[#6B5B61] dark:text-[#B7A6AC] mb-2">Generated Draft</div>
              <div className="p-3.5 rounded-lg bg-[#F6F1EA] dark:bg-[#23191D] text-xs leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto">
                {generatedCopy}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const { user, business, apiFetch, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [businessName, setBusinessName] = useState(business?.name || '');
  const [category, setCategory] = useState(business?.category || 'Jewellery');
  const [gstin, setGstin] = useState(business?.gstin || '');
  const [phone, setPhone] = useState(business?.phone || '');
  const [address, setAddress] = useState(business?.address || '');
  const [city, setCity] = useState(business?.city || '');
  const [stateVal, setStateVal] = useState(business?.state || '');
  const [whatsappOptIn, setWhatsappOptIn] = useState(Boolean(business?.whatsappOptIn));
  const [auditLogs, setAuditLogs] = useState<Array<{ id: number; action: string; actorEmail: string; details: string; createdAt: string }>>([]);
  const [waConfigured, setWaConfigured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) setFullName(user.fullName);
    if (business) {
      setBusinessName(business.name);
      setCategory(business.category);
      setGstin(business.gstin || '');
      setPhone(business.phone || '');
      setAddress(business.address || '');
      setCity(business.city || '');
      setStateVal(business.state || '');
      setWhatsappOptIn(business.whatsappOptIn);
    }
  }, [user, business]);

  useEffect(() => {
    apiFetch<{ logs: any[] }>('/api/audit-logs')
      .then((d) => setAuditLogs(d.logs))
      .catch(() => {});
    apiFetch<{ configured: boolean }>('/api/whatsapp/notifications')
      .then((d) => setWaConfigured(d.configured))
      .catch(() => {});
  }, [apiFetch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');
    try {
      await apiFetch('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          businessName,
          category,
          gstin,
          phone,
          address,
          city,
          state: stateVal,
          whatsappOptIn,
        }),
      });
      await refreshProfile();
      setNotice('Business and account settings saved.');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold">Account & Business Settings</h1>
        <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-0.5">
          Manage GST billing details, WhatsApp Business API readiness, and workspace security logs.
        </p>
      </div>

      {notice && (
        <div className="p-3 rounded-lg text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg text-xs bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-semibold">Merchant Profile & GST Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Owner Name</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Business Name</label>
              <input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              >
                {['Jewellery', 'Clothing', 'Electronics', 'Grocery', 'Retail', 'Wholesale', 'Manufacturing'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">GSTIN (Printed on Tax Invoices)</label>
              <input
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="08AABCU9603R1ZM"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">City</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">State</label>
              <input
                value={stateVal}
                onChange={(e) => setStateVal(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Showroom / Registered Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DDD1C7] dark:border-[#34262B] bg-[#FDFBF7] dark:bg-[#140E11]"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="mt-0.5 accent-[#681B32]"
            />
            <span>Enable WhatsApp Business notifications for opted-in customers.</span>
          </label>

          <button
            disabled={saving}
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#681B32] text-white hover:bg-[#521426] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
            <h2 className="text-base font-semibold">Official WhatsApp Business API</h2>
            <p className="text-xs text-[#6B5B61] dark:text-[#B7A6AC] mt-2 leading-relaxed">
              Status:{' '}
              <span className="font-semibold text-[#1C1618] dark:text-white">
                {waConfigured
                  ? 'Connected via Meta Cloud API credentials'
                  : 'Consent & template logging active (set WHATSAPP_BUSINESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID on the server for live dispatch)'}
              </span>
            </p>
          </div>

          <div className="bg-white dark:bg-[#1B1417] border border-[#E6DDD5] dark:border-[#2E2328] rounded-xl p-6">
            <h2 className="text-base font-semibold mb-3">Security Audit Trail</h2>
            <div className="divide-y divide-[#F0E8E1] dark:divide-[#271D21] max-h-64 overflow-y-auto text-xs">
              {auditLogs.length === 0 ? (
                <p className="text-[#6B5B61]">No recent events logged.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5">
                    <div className="font-mono font-semibold">{log.action}</div>
                    <div className="text-[#6B5B61] dark:text-[#B7A6AC]">
                      {log.details || log.actorEmail} · {formatShortDate(log.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
