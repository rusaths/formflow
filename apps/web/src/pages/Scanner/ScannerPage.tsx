import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Copy,
  FileCheck2,
  Play,
  QrCode,
  RefreshCw,
  ShieldOff,
  Smartphone,
  Wifi
} from 'lucide-react';
import type { ConnectionState } from '@formflow/shared-types';
import { useAppStore } from '../../store/AppStoreContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { ScannerStatusCard } from '../../components/scanner/ScannerStatusCard';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import {
  buildMobilePairingUrl,
  createPairingSession,
  DesktopPairingClient,
  fetchNetworkInfo,
  revokePairingSession,
  type NetworkInfoResponse,
  type TransferCompleteInfo,
  type TransferProgressInfo
} from '../../services/communication';
import { runStudentOcrApi } from '../../services/ocr';

export function ScannerPage() {
  const { batches, studentRecords, settings, refreshFromApi, updateStudent } = useAppStore();

  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [deviceLabel, setDeviceLabel] = useState<string | null>(null);
  const [transportMode, setTransportMode] = useState<'lan' | 'relay'>(settings.communicationMode);
  const [targetBatchId, setTargetBatchId] = useState<string>('');
  const [networkInfo, setNetworkInfo] = useState<NetworkInfoResponse | null>(null);
  const [selectedLanIp, setSelectedLanIp] = useState<string>('');
  const [sessionInfo, setSessionInfo] = useState<{
    sessionId: string;
    pairingToken: string;
    desktopSecret: string;
    expiresAt: string;
  } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [pairingUrl, setPairingUrl] = useState<string>('');
  const [progressMap, setProgressMap] = useState<Record<string, TransferProgressInfo>>({});
  const [receivedPages, setReceivedPages] = useState<TransferCompleteInfo[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const clientRef = useRef<DesktopPairingClient | null>(null);

  useEffect(() => {
    fetchNetworkInfo()
      .then((info) => {
        setNetworkInfo(info);
        if (info.lanIps[0]) {
          setSelectedLanIp(info.lanIps[0]);
        }
      })
      .catch(() => {
        // Offline fallback handled cleanly
      });

    return () => {
      clientRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!sessionInfo) {
      setQrDataUrl('');
      setPairingUrl('');
      return;
    }

    const url = buildMobilePairingUrl({
      sessionId: sessionInfo.sessionId,
      pairingToken: sessionInfo.pairingToken,
      transportMode,
      lanIp: selectedLanIp || undefined,
      apiPort: networkInfo?.apiPort ?? 4000,
      publicWebUrl: networkInfo?.publicWebUrl,
      publicWsUrl: networkInfo?.publicWsUrl
    });
    setPairingUrl(url);
    QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      color: { dark: '#0B3B2B', light: '#FFFFFF' }
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [sessionInfo, transportMode, selectedLanIp, networkInfo]);

  const handleStartPairing = async () => {
    setErrorMsg(null);
    clientRef.current?.disconnect();

    try {
      const created = await createPairingSession({
        transportMode,
        batchId: targetBatchId || null
      });
      setSessionInfo(created);
      const wsBase = import.meta.env.VITE_WS_URL || 'ws://localhost:4000/ws';
      const client = new DesktopPairingClient(
        created.sessionId,
        created.desktopSecret,
        wsBase,
        {
          onStateChange: (state, label) => {
            setConnectionState(state);
            if (label !== undefined) setDeviceLabel(label);
          },
          onProgress: (info) => {
            setProgressMap((prev) => ({ ...prev, [info.transferId]: info }));
          },
          onPageComplete: (info) => {
            setProgressMap((prev) => {
              const next = { ...prev };
              delete next[info.transferId];
              return next;
            });
            setReceivedPages((prev) => [info, ...prev]);
            void refreshFromApi();
          },
          onError: (msg) => setErrorMsg(msg)
        }
      );
      clientRef.current = client;
      client.connect();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not reach FormFlow API server to start QR pairing.'
      );
    }
  };

  const handleRevokeSession = async () => {
    if (!sessionInfo) return;
    clientRef.current?.disconnect();
    await revokePairingSession(sessionInfo.sessionId).catch(() => {});
    setSessionInfo(null);
    setConnectionState('disconnected');
    setDeviceLabel(null);
  };

  const handleCopyLink = async () => {
    if (!pairingUrl) return;
    await navigator.clipboard.writeText(pairingUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Group received pages by studentId
  const groupedStudents = receivedPages.reduce<Record<string, TransferCompleteInfo[]>>(
    (acc, item) => {
      const list = acc[item.studentId] ?? [];
      list.push(item);
      acc[item.studentId] = list;
      return acc;
    },
    {}
  );

  const handleQueueStudentOcr = async (studentId: string) => {
    setErrorMsg(null);
    try {
      await runStudentOcrApi(studentId, {
        ocrProvider: settings.ocrProvider,
        aiProvider: settings.aiProvider,
        institutionalConsentGranted: settings.institutionalConsent
      });
      await refreshFromApi();
    } catch (err) {
      const record = studentRecords.find((s) => s.id === studentId);
      if (record) {
        await updateStudent({ ...record, processingStatus: 'pending_ocr' });
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not run OCR immediately; marked pending.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Desktop Scanner Receiver"
        subtitle="Generate an authenticated pairing QR code and receive multi-page student admission scans in real time."
        actions={
          <Link
            to="/mobile"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-forest-900 hover:bg-forest-50 transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            Open Mobile Scanner UI
          </Link>
        }
      />

      <ScannerStatusCard state={connectionState} deviceLabel={deviceLabel} />

      {errorMsg ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Session Configuration</h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Connection Mode
            </label>
            <select
              value={transportMode}
              onChange={(e) => setTransportMode(e.target.value as 'lan' | 'relay')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="lan">Same Wi-Fi (Local Network)</option>
              <option value="relay">Internet Relay (WSS / Public URL)</option>
            </select>
          </div>

          {transportMode === 'lan' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Host LAN IP Address
              </label>
              <select
                value={selectedLanIp}
                onChange={(e) => setSelectedLanIp(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {networkInfo?.lanIps.length ? (
                  networkInfo.lanIps.map((ip) => (
                    <option key={ip} value={ip}>
                      {ip}
                    </option>
                  ))
                ) : (
                  <option value="localhost">localhost (local testing)</option>
                )}
              </select>
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assign Incoming Scans to Batch
            </label>
            <select
              value={targetBatchId}
              onChange={(e) => setTargetBatchId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="">Unassigned</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={() => void handleStartPairing()} className="flex-1">
              {sessionInfo ? <RefreshCw className="w-4 h-4" /> : <QrCode className="w-4 h-4" />}
              {sessionInfo ? 'Rotate QR Session' : 'Generate Pairing QR'}
            </Button>
            {sessionInfo ? (
              <Button variant="danger" onClick={() => void handleRevokeSession()} title="Revoke pairing">
                <ShieldOff className="w-4 h-4" />
              </Button>
            ) : null}
          </div>
        </Card>

        <Card className="p-5 flex flex-col items-center justify-center text-center">
          {qrDataUrl ? (
            <div className="space-y-3 w-full flex flex-col items-center">
              <img
                src={qrDataUrl}
                alt="FormFlow Pairing QR Code"
                className="w-52 h-52 rounded-xl border border-slate-200 p-2 bg-white"
              />
              <p className="text-xs text-slate-600 max-w-xs">
                Scan with your phone camera to open the authenticated Mobile Scanner session.
              </p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => void handleCopyLink()}>
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Copied URL' : 'Copy Pairing Link'}
                </Button>
              </div>
              <p className="text-[11px] text-slate-400">
                Session: {sessionInfo?.sessionId} · Expires{' '}
                {sessionInfo ? new Date(sessionInfo.expiresAt).toLocaleTimeString() : ''}
              </p>
            </div>
          ) : (
            <div className="py-10 space-y-2">
              <Wifi className="w-9 h-9 text-forest-800 mx-auto" />
              <p className="text-sm font-medium text-slate-800">No Active Pairing QR</p>
              <p className="text-xs text-slate-500 max-w-xs">
                Click &ldquo;Generate Pairing QR&rdquo; to establish an authenticated mobile-to-desktop
                transfer channel.
              </p>
            </div>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Incoming Student Scans</h2>
            <Badge tone="forest">{Object.keys(groupedStudents).length} student(s)</Badge>
          </div>

          {Object.values(progressMap).length > 0 ? (
            <div className="space-y-2">
              {Object.values(progressMap).map((tx) => (
                <div key={tx.transferId} className="p-2.5 rounded-lg bg-forest-50 border border-forest-100">
                  <div className="flex justify-between text-xs font-medium text-forest-900 mb-1">
                    <span>
                      Receiving Page {tx.pageNumber} of {tx.totalPages}
                    </span>
                    <span>{tx.progress}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-forest-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-forest-800 transition-all"
                      style={{ width: `${tx.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {Object.keys(groupedStudents).length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Captured pages sent from the paired mobile scanner will be grouped by student here.
            </p>
          ) : (
            <div className="space-y-3">
              {Object.entries(groupedStudents).map(([studentId, pages]) => (
                <div
                  key={studentId}
                  className="p-3 rounded-xl border border-slate-200 space-y-2 bg-slate-50/50"
                >
                  <div className="flex items-center justify-between">
                    <Link
                      to={`/students/${studentId}`}
                      className="text-xs font-semibold text-forest-900 hover:underline inline-flex items-center gap-1"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      {studentId}
                    </Link>
                    <Badge tone="success">{pages.length} page(s)</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {pages.map((p) => (
                      <span
                        key={p.pageId}
                        className="px-2 py-0.5 text-[11px] rounded bg-white border border-slate-200 text-slate-700"
                      >
                        Page {p.pageNumber}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Link
                      to={`/students/${studentId}`}
                      className="text-xs font-medium text-forest-900 underline"
                    >
                      Open Record
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleQueueStudentOcr(studentId)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Queue OCR
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
