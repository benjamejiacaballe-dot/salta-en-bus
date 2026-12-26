import {
  ArrowCounterClockwise,
  CaretDown,
  CheckCircle,
  DownloadSimple,
  FileCode,
  FileCsv,
  UploadSimple,
  Warning,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  parseImportedText,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_JSON_TEMPLATE,
  type ImportParseResult,
} from '../data/saetaNetwork';
import { enrichBranchesWithOnlinePaths } from '../services/onlineRouting';
import { CATEGORY_META, type BusBranch, type SaetaNetworkDataset } from '../types/transit';

export interface DataImporterPanelProps {
  dataset: SaetaNetworkDataset;
  onApplyImport: (incoming: BusBranch[]) => void;
  onResetToBase: () => void;
  onNotify?: (message: string) => void;
  onResetWithUndo?: () => void;
}

const FORMAT_FIELDS: { field: string; detail: string }[] = [
  { field: 'category', detail: 'urbano, metropolitano o troncal' },
  { field: 'corridor_id', detail: 'Identificador del corredor (ej. corredor-1)' },
  { field: 'corridor_name', detail: 'Nombre visible (ej. Corredor 1)' },
  { field: 'branch_code', detail: 'Código corto del ramal (ej. 1A, TNS)' },
  { field: 'branch_name', detail: 'Nombre descriptivo del ramal' },
  { field: 'headway_min', detail: 'Frecuencia estimada en minutos' },
  { field: 'stop_order', detail: 'Orden secuencial de la parada (1, 2, 3…)' },
  { field: 'stop_name', detail: 'Nombre o esquina de la parada' },
  { field: 'lat', detail: 'Latitud decimal (ej. -24.7892)' },
  { field: 'lng', detail: 'Longitud decimal (ej. -65.4103)' },
];

function getRecoveryHint(filename: string, errorMessage: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv')) {
    if (errorMessage.toLowerCase().includes('columna')) {
      return 'Revisá la fila de encabezados con la plantilla CSV y usá punto decimal en lat y lng.';
    }
    return 'Asegurate de incluir al menos 2 paradas válidas por ramal con lat y lng numéricos.';
  }
  if (lower.endsWith('.geojson')) {
    return 'Cada parada debe ser un Feature Point con category, code, stopName y order en properties.';
  }
  if (lower.endsWith('.json')) {
    return 'Usá un arreglo de ramales o un objeto con la clave "branches" y al menos 2 paradas cada uno.';
  }
  return 'Guardá tus datos con extensión .json, .geojson o .csv antes de volver a subirlos.';
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataImporterPanel({
  dataset,
  onApplyImport,
  onResetToBase,
  onNotify,
  onResetWithUndo,
}: DataImporterPanelProps) {
  const inputId = useId();
  const applyHintId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ImportParseResult | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const totalCount = dataset.branches.length;
  const customCount = dataset.branches.filter((b) => b.dataStatus === 'usuario').length;
  const baseCount = dataset.branches.filter((b) => b.dataStatus !== 'usuario').length;

  const validBranches = parseResult?.branches ?? [];
  const canApply = validBranches.length > 0 && !parseResult?.error;

  async function processFile(file: File): Promise<void> {
    setFeedback(null);
    setReadError(null);
    setConfirmingReset(false);
    setSelectedFileName(file.name);

    try {
      const text = await file.text();
      const result = parseImportedText(file.name, text);
      setParseResult(result);
    } catch {
      setParseResult(null);
      setReadError(
        `No pudimos leer "${file.name}". Verificá que el archivo esté accesible y en formato texto.`
      );
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void processFile(file);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  }

  function handleClearPreview(): void {
    setSelectedFileName(null);
    setParseResult(null);
    setReadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleApply(): void {
    if (!canApply) return;
    const importedSnapshot = [...validBranches];
    const branchCount = importedSnapshot.length;
    const stopCount = importedSnapshot.reduce((sum, branch) => sum + branch.stops.length, 0);
    const originName = selectedFileName ? ` desde ${selectedFileName}` : '';
    const appliedMessage = `Se integraron ${branchCount} ${branchCount === 1 ? 'ramal' : 'ramales'} con ${stopCount} paradas${originName}.`;

    onApplyImport(importedSnapshot);
    onNotify?.(appliedMessage);
    setParseResult(null);
    setSelectedFileName(null);
    setReadError(null);
    setFeedback(appliedMessage);

    void enrichBranchesWithOnlinePaths(importedSnapshot).then(({ updated, enrichedCount }) => {
      if (enrichedCount > 0 && updated.length > 0) {
        const enrichedMessage = `Se integraron ${branchCount} ${branchCount === 1 ? 'ramal' : 'ramales'} (${enrichedCount} ajustados a calles reales)${originName}.`;
        onApplyImport(updated);
        onNotify?.(enrichedMessage);
        setFeedback(enrichedMessage);
      }
    });
  }

  function handleConfirmReset(): void {
    if (onResetWithUndo) {
      onResetWithUndo();
    } else {
      onResetToBase();
    }
    setConfirmingReset(false);
    setParseResult(null);
    setSelectedFileName(null);
    setReadError(null);
    setFeedback('Se restauró la red oficial SAETA.');
  }

  function handleExportNetwork(): void {
    triggerFileDownload(
      'salta-en-bus-red.json',
      JSON.stringify(dataset, null, 2),
      'application/json;charset=utf-8'
    );
    onNotify?.('Red exportada en JSON');
  }

  const visibleWarnings = parseResult?.warnings.slice(0, 6) ?? [];
  const hiddenWarningsCount = Math.max(0, (parseResult?.warnings.length ?? 0) - visibleWarnings.length);
  const errorText = readError ?? parseResult?.error ?? null;

  return (
    <section aria-labelledby="importer-heading" className="space-y-6">
      <div className="space-y-2">
        <h2
          id="importer-heading"
          className="font-display font-bold text-[25px] tracking-[-0.025em] leading-tight text-[#ffffff]"
        >
          Cargar rutas y paradas
        </h2>
        <p className="text-[15px] leading-relaxed text-[#c8d0cd]">
          Subí tus recorridos reales de SAETA en <span className="font-code text-[#ffffff]">.json</span>,{' '}
          <span className="font-code text-[#ffffff]">.geojson</span> o{' '}
          <span className="font-code text-[#ffffff]">.csv</span> para las 3 categorías activas:{' '}
          <span className="font-semibold text-[#ffffff]">Urbano</span>,{' '}
          <span className="font-semibold text-[#ffffff]">Metropolitano</span> y{' '}
          <span className="font-semibold text-[#ffffff]">Troncales</span>. Cualquier otra categoría se descarta automáticamente.
        </p>
      </div>

      <div className="space-y-2">
        <div
          className="grid grid-cols-3 divide-x divide-[#262626] border-y border-[#262626] py-3.5"
          aria-label="Resumen de la red actual"
        >
          <div className="pr-3">
            <p className="font-display font-bold tabular-nums text-[24px] leading-none text-[#ffffff]">
              {totalCount}
            </p>
            <p className="text-[13px] text-[#c8d0cd] mt-1.5">Ramales activos</p>
          </div>
          <div className="px-3">
            <p className="font-display font-bold tabular-nums text-[24px] leading-none text-[#7be6cd]">
              {customCount}
            </p>
            <p className="text-[13px] text-[#c8d0cd] mt-1.5">Datos propios</p>
          </div>
          <div className="pl-3">
            <p className="font-display font-bold tabular-nums text-[24px] leading-none text-[#ffffff]">
              {baseCount}
            </p>
            <p className="text-[13px] text-[#c8d0cd] mt-1.5">Red oficial</p>
          </div>
        </div>
        <p className="text-[12px] text-[#c8d0cd] font-tabular">
          {customCount > 0 ? 'Red con datos propios' : 'Red oficial'} · Actualizado{' '}
          {/^\d{4}-\d{2}-\d{2}$/.test(dataset.updatedAt)
            ? dataset.updatedAt.split('-').reverse().join('/')
            : dataset.updatedAt}
        </p>
      </div>

      <div className="space-y-3">
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-[16px] border border-dashed p-6 text-center space-y-4 transition-colors ${
            isDragging
              ? 'border-[#ef443b] bg-[#220807]'
              : 'border-[#5e5e5e] bg-[#0a0a0a]'
          }`}
        >
          <div className="space-y-1.5">
            <p className="text-[15px] font-semibold text-[#ffffff]">
              {isDragging
                ? 'Soltá el archivo acá para analizarlo'
                : 'Arrastrá tu archivo o elegilo desde el equipo'}
            </p>
            <p className="text-[13px] text-[#c8d0cd]">
              Formatos admitidos: JSON, GeoJSON o CSV con al menos 2 paradas por ramal.
            </p>
          </div>

          <div className="inline-flex justify-center">
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              accept=".json,.geojson,.csv"
              onChange={handleFileInputChange}
              className="peer sr-only"
            />
            <label
              htmlFor={inputId}
              className="salta-press min-h-[52px] min-w-[48px] px-5 rounded-[12px] bg-[#ffffff] hover:bg-[#e6e6e6] text-[#000000] text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-[#ffffff] peer-focus-visible:outline-offset-2 peer-focus-visible:shadow-[0_0_0_4px_#000000]"
            >
              <UploadSimple size={18} weight="bold" className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span>{selectedFileName ? 'Elegir otro archivo' : 'Seleccionar archivo'}</span>
            </label>
          </div>

          {selectedFileName && (
            <p className="text-[12px] font-tabular text-[#c8d0cd] break-all">
              Archivo seleccionado: <span className="font-medium text-[#ffffff]">{selectedFileName}</span>
            </p>
          )}
        </div>

        {feedback && (
          <div
            role="status"
            className="rounded-[12px] bg-[#06211b] text-[#7be6cd] p-3.5 flex items-start gap-2.5 text-[13px] leading-snug"
          >
            <CheckCircle size={18} weight="bold" className="w-[18px] h-[18px] mt-0.5 shrink-0" aria-hidden="true" />
            <span className="font-medium">{feedback}</span>
          </div>
        )}

        {errorText && (
          <div
            role="alert"
            className="rounded-[12px] bg-[#220807] text-[#ffbeb9] p-3.5 flex items-start gap-2.5 text-[13px] leading-snug"
          >
            <WarningCircle size={18} weight="bold" className="w-[18px] h-[18px] mt-0.5 shrink-0" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="font-semibold break-words">{errorText}</p>
              <p className="text-[12px]">
                {getRecoveryHint(selectedFileName ?? '', errorText)}
              </p>
            </div>
          </div>
        )}

        {visibleWarnings.length > 0 && (
          <div
            role="status"
            className="rounded-[12px] bg-[#211103] text-[#ffcb99] p-3.5 space-y-2 text-[12px] leading-snug"
          >
            <div className="flex items-center gap-2 font-semibold text-[13px]">
              <Warning size={18} weight="bold" className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span>
                Avisos detectados ({parseResult?.warnings.length})
              </span>
            </div>
            <ul className="space-y-1 pl-6 list-disc">
              {visibleWarnings.map((warning, idx) => (
                <li key={`${idx}-${warning}`} className="break-words">
                  {warning}
                </li>
              ))}
            </ul>
            {hiddenWarningsCount > 0 && (
              <p className="font-medium">
                Y {hiddenWarningsCount} {hiddenWarningsCount === 1 ? 'aviso más' : 'avisos más'}.
              </p>
            )}
          </div>
        )}

        {validBranches.length > 0 && (
          <div className="rounded-[16px] bg-[#0a0a0a] border border-[#262626] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-bold text-[15px] text-[#ffffff]">
                  Vista previa lista ({validBranches.length}{' '}
                  {validBranches.length === 1 ? 'ramal' : 'ramales'})
                </h3>
                <p className="text-[12px] text-[#c8d0cd]">
                  Se integrarán como datos propios al confirmar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearPreview}
                className="salta-press min-h-[48px] min-w-[48px] px-3 rounded-[12px] inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#c8d0cd] hover:bg-[#1a1a1a] hover:text-[#ffffff] cursor-pointer shrink-0"
                aria-label="Descartar vista previa"
              >
                <X size={16} weight="regular" className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Descartar</span>
              </button>
            </div>

            <ul className="divide-y divide-[#262626] max-h-60 overflow-y-auto panel-scroll pr-1">
              {validBranches.map((branch) => {
                const meta = CATEGORY_META[branch.category];
                return (
                  <li key={branch.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[12px] font-display font-bold whitespace-nowrap"
                          style={{ backgroundColor: meta.tint, color: meta.tintInk }}
                        >
                          {branch.code}
                        </span>
                        <span className="text-[13px] font-semibold text-[#ffffff] break-words">
                          {branch.name}
                        </span>
                      </div>
                      <p className="text-[12px] text-[#c8d0cd]">
                        {meta.label} · {branch.corridorName}
                      </p>
                    </div>
                    <div className="text-right font-tabular text-[12px] text-[#c8d0cd] shrink-0 space-y-0.5">
                      <p className="font-medium text-[#ffffff]">
                        {branch.stops.length} paradas
                      </p>
                      <p>cada {branch.headwayMin} min</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={handleApply}
            disabled={!canApply}
            aria-describedby={!canApply ? applyHintId : undefined}
            className={`salta-press min-h-[52px] min-w-[48px] w-full px-4 rounded-[12px] text-[15px] font-semibold inline-flex items-center justify-center gap-2 ${
              canApply
                ? 'bg-[#c42b23] hover:bg-[#a8221b] text-[#ffffff] cursor-pointer'
                : 'border border-[#262626] bg-[#121212] text-[#c8d0cd] cursor-not-allowed'
            }`}
          >
            <CheckCircle
              size={18}
              weight={canApply ? 'bold' : 'regular'}
              className="w-[18px] h-[18px] shrink-0"
              aria-hidden="true"
            />
            <span>Aplicar e integrar ramales</span>
          </button>
          {!canApply && (
            <p id={applyHintId} className="text-[12px] text-[#c8d0cd] text-center">
              Seleccioná un archivo para habilitar
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3 pt-4 border-t border-[#262626]">
        <h3 className="font-display font-bold text-[15px] text-[#ffffff]">
          Plantillas de ejemplo
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                'plantilla-saeta.json',
                SAMPLE_JSON_TEMPLATE,
                'application/json;charset=utf-8'
              )
            }
            className="salta-press min-h-[48px] min-w-[48px] w-full px-3 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] hover:bg-[#161616] text-[#ffffff] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileCode size={16} weight="regular" className="w-4 h-4 shrink-0 text-[#c8d0cd]" aria-hidden="true" />
            <span>Plantilla JSON</span>
            <DownloadSimple size={14} weight="regular" className="w-3.5 h-3.5 shrink-0 text-[#c8d0cd]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() =>
              triggerFileDownload(
                'plantilla-saeta.csv',
                SAMPLE_CSV_TEMPLATE,
                'text/csv;charset=utf-8'
              )
            }
            className="salta-press min-h-[48px] min-w-[48px] w-full px-3 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] hover:bg-[#161616] text-[#ffffff] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileCsv size={16} weight="regular" className="w-4 h-4 shrink-0 text-[#c8d0cd]" aria-hidden="true" />
            <span>Plantilla CSV</span>
            <DownloadSimple size={14} weight="regular" className="w-3.5 h-3.5 shrink-0 text-[#c8d0cd]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleExportNetwork}
            className="salta-press col-span-2 min-h-[48px] min-w-[48px] w-full px-4 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] hover:bg-[#161616] text-[#ffffff] text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <DownloadSimple size={16} weight="regular" className="w-4 h-4 shrink-0 text-[#c8d0cd]" aria-hidden="true" />
            <span>Exportar red (.json)</span>
          </button>
        </div>
      </div>

      <div className="space-y-3 pt-4 border-t border-[#262626]">
        <div className="space-y-1">
          <h3 className="font-display font-bold text-[15px] text-[#ffffff]">
            Red oficial SAETA
          </h3>
          <p className="text-[13px] text-[#c8d0cd]">
            {customCount > 0
              ? `Tenés ${customCount} ${customCount === 1 ? 'ramal propio guardado' : 'ramales propios guardados'} en este navegador.`
              : 'Actualmente estás usando la red oficial SAETA completa sin modificaciones.'}
          </p>
        </div>

        {!confirmingReset ? (
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setConfirmingReset(true);
            }}
            className="salta-press min-h-[52px] min-w-[48px] w-full px-4 rounded-[12px] border border-[#5e5e5e] bg-[#0a0a0a] hover:bg-[#161616] text-[#ffffff] text-[15px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowCounterClockwise size={18} weight="regular" className="w-[18px] h-[18px] shrink-0 text-[#c8d0cd]" aria-hidden="true" />
            <span>Restaurar red oficial SAETA</span>
          </button>
        ) : (
          <div
            role="alertdialog"
            aria-labelledby="reset-confirm-title"
            className="rounded-[12px] bg-[#220807] p-4 space-y-3"
          >
            <p id="reset-confirm-title" className="text-[13px] font-medium text-[#ffbeb9] leading-snug">
              ¿Descartar los datos cargados localmente y volver a la red oficial SAETA?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleConfirmReset}
                className="salta-press min-h-[48px] min-w-[160px] flex-1 px-4 rounded-[12px] bg-[#c42b23] hover:bg-[#a8221b] text-[#ffffff] text-[13px] font-semibold cursor-pointer"
              >
                Confirmar restauración
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="salta-press min-h-[48px] min-w-[112px] px-4 rounded-[12px] border border-[#666666] bg-[#0a0a0a] hover:bg-[#161616] text-[#ffffff] text-[13px] font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>

      <details className="group pt-4 border-t border-[#262626]">
        <summary className="salta-press min-h-[48px] flex items-center justify-between gap-3 cursor-pointer font-display font-bold text-[15px] text-[#ffffff] list-none [&::-webkit-details-marker]:hidden rounded-[12px] hover:bg-[#121212] px-2 -mx-2">
          <span>Ver referencia de columnas (JSON / CSV)</span>
          <CaretDown
            size={20}
            weight="regular"
            className="w-5 h-5 shrink-0 text-[#c8d0cd] transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="pt-2">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#262626]">
                <th className="py-2 pr-3 text-[12px] font-semibold text-[#ffffff] w-[42%]">
                  Campo
                </th>
                <th className="py-2 text-[12px] font-semibold text-[#ffffff]">
                  Valor esperado
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262626]">
              {FORMAT_FIELDS.map(({ field, detail }) => (
                <tr key={field}>
                  <td className="py-2 pr-3 font-tabular text-[12px] font-medium text-[#ffffff] whitespace-nowrap align-top">
                    {field}
                  </td>
                  <td className="py-2 text-[12px] text-[#c8d0cd] align-top leading-snug">
                    {detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
