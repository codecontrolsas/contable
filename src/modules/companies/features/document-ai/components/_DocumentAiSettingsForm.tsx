'use client';

import { Loader2, Save, Zap } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Label } from '@/shared/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/shared/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import { usePermissions } from '@/shared/hooks/usePermissions';
import {
  DEFAULT_DOCUMENT_AI_MODEL,
  DOCUMENT_AI_MODELS,
  DOCUMENT_AI_PROVIDER_LABELS,
  isModelOfProvider,
} from '@/shared/lib/document-ai/models';
import type { DocumentAiProviderName } from '@/shared/lib/document-ai/types';

import { saveDocumentAiSettings, testDocumentAiSettings } from '../actions.server';
import type { DocumentAiSettingsView } from '../validators';
import { _ApiKeyField } from './_ApiKeyField';

const MISSING_ENCRYPTION =
  'Falta configurar ARCA_ENCRYPTION_KEY en el servidor (64 caracteres hexadecimales).';
const PROVIDERS: DocumentAiProviderName[] = ['anthropic', 'minimax'];
const EMPTY_KEYS: Record<DocumentAiProviderName, string> = { anthropic: '', minimax: '', xai: '', deepseek: '' };
const NOT_CLEARED: Record<DocumentAiProviderName, boolean> = {
  anthropic: false,
  minimax: false,
  xai: false,
  deepseek: false,
};

export function _DocumentAiSettingsForm({ initial }: { initial: DocumentAiSettingsView }) {
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission('company.general.users', 'update');
  const [provider, setProvider] = useState(initial.provider);
  const [model, setModel] = useState(
    isModelOfProvider(initial.provider, initial.model) ? initial.model : DEFAULT_DOCUMENT_AI_MODEL[initial.provider]
  );
  const [keys, setKeys] = useState<Record<DocumentAiProviderName, string>>(EMPTY_KEYS);
  const [cleared, setCleared] = useState<Record<DocumentAiProviderName, boolean>>(NOT_CLEARED);
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);

  // Grok y DeepSeek se agregan a la pantalla en la tarea siguiente.
  const last4: Record<DocumentAiProviderName, string | null> = {
    anthropic: initial.anthropicKeyLast4,
    minimax: initial.minimaxKeyLast4,
    xai: null,
    deepseek: null,
  };
  const unreadable: Record<DocumentAiProviderName, boolean> = {
    anthropic: initial.anthropicKeyUnreadable,
    minimax: initial.minimaxKeyUnreadable,
    xai: false,
    deepseek: false,
  };
  const providerLabel = DOCUMENT_AI_PROVIDER_LABELS[provider];

  const payload = () => ({
    provider,
    model,
    anthropicKey: keys.anthropic,
    minimaxKey: keys.minimax,
    clearAnthropicKey: cleared.anthropic && !keys.anthropic.trim(),
    clearMinimaxKey: cleared.minimax && !keys.minimax.trim(),
  });

  const run = async (kind: 'save' | 'test') => {
    setBusy(kind);
    try {
      const result = await (kind === 'save' ? saveDocumentAiSettings : testDocumentAiSettings)(payload());
      if (!result.ok) {
        toast.error(result.error);
      } else if (kind === 'test') {
        toast.success('La conexión funciona');
      } else {
        toast.success('Configuración guardada');
        setKeys(EMPTY_KEYS);
        setCleared(NOT_CLEARED);
      }
    } catch {
      toast.error(kind === 'save' ? 'No se pudo guardar la configuración' : 'No se pudo probar la conexión');
    } finally {
      setBusy(null);
    }
  };

  const changeProvider = (value: string) => {
    const next = value as DocumentAiProviderName;
    setProvider(next);
    setModel(DEFAULT_DOCUMENT_AI_MODEL[next]);
  };

  return (
    <div className="space-y-6">
      {!initial.encryptionReady && (
        <Alert variant="destructive">
          <AlertDescription>{MISSING_ENCRYPTION}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Proveedor y modelo</CardTitle>
          <CardDescription>Qué servicio lee las facturas de compras y ventas de tu empresa.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <RadioGroup value={provider} onValueChange={changeProvider} disabled={!canUpdate} className="flex gap-6">
            {PROVIDERS.map((name) => (
              <div key={name} className="flex items-center gap-2">
                <RadioGroupItem value={name} id={`provider-${name}`} />
                <Label htmlFor={`provider-${name}`}>{DOCUMENT_AI_PROVIDER_LABELS[name]}</Label>
              </div>
            ))}
          </RadioGroup>
          <div className="max-w-sm space-y-2">
            <Label>Modelo</Label>
            <Select value={model} onValueChange={setModel} disabled={!canUpdate}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_AI_MODELS[provider].map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Claves</CardTitle>
          <CardDescription>Se guardan cifradas y nunca se vuelven a mostrar completas.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {PROVIDERS.map((name) => (
            <_ApiKeyField
              // Al guardar cambian los últimos 4: se remonta para salir del modo "cambiando".
              key={`${name}-${last4[name] ?? 'none'}`}
              providerLabel={DOCUMENT_AI_PROVIDER_LABELS[name]}
              last4={last4[name]}
              unreadable={unreadable[name]}
              value={keys[name]}
              cleared={cleared[name]}
              disabled={!canUpdate || busy !== null}
              onChange={(value) => setKeys((prev) => ({ ...prev, [name]: value }))}
              onClear={() => setCleared((prev) => ({ ...prev, [name]: true }))}
              onUndoClear={() => setCleared((prev) => ({ ...prev, [name]: false }))}
            />
          ))}
        </CardContent>
      </Card>
      <Alert>
        <AlertDescription>Los archivos que subas se envían a {providerLabel} para leerlos.</AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={!canUpdate || busy !== null} onClick={() => run('test')}>
          {busy === 'test' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Zap className="mr-2 h-4 w-4" />}
          Probar conexión
        </Button>
        <Button
          type="button"
          disabled={!canUpdate || busy !== null || !initial.encryptionReady}
          onClick={() => run('save')}
        >
          {busy === 'save' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Guardar
        </Button>
      </div>
    </div>
  );
}
