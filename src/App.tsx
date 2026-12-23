import { useEffect } from 'react';
import { PlanCanvas } from './render/PlanCanvas';
import { initTools } from './tools';
import { ContextMenu } from './ui/ContextMenu';
import { DialogHost } from './ui/DialogHost';
import { KitchenWizard, KitchenWizardBar } from './ui/furniture/KitchenWizard';
import { KitchenPickBanner } from './ui/furniture/KitchenBuildPanel';
import { BrushStrip } from './ui/BrushStrip';
import { installDialogFocus } from './ui/dialogFocus';
import { StartScreen } from './ui/StartScreen';
import { FixtureOffer } from './ui/FixtureOffer';
import { PipeOffer } from './ui/PipesPanel';
import { ToolStepStrip } from './ui/ToolStepStrip';
import { FloatingActions } from './ui/FloatingActions';
import { SidePanel } from './ui/SidePanel';
import { StatusBar } from './ui/StatusBar';
import { ModeBar, Toolbar } from './ui/Toolbar';
import { WallElevationArea } from './ui/WallElevationArea';
import { CatalogDrawer, ToolPalette } from './ui/ToolPalette';
import { RebuildLegend } from './ui/RebuildLegend';
import { CanvasCorner, SettingsModal, WarningsPopover } from './ui/Overlays';
import { useEditor } from './store/editor';
import { ExportPngDialog } from './ui/ExportDialog';
import { View3DArea } from './ui/View3DArea';
import { initMyModules } from './commands/myModuleActions';
import { loadRoller } from './commands/brushActions';
import { initMyMaterials } from './commands/finishActions';
import { LayersFlyout } from './ui/LayersPanel';
import { useAutosave } from './ui/useAutosave';
import { useHotkeys } from './ui/useHotkeys';
import { FirstRunOffer, HelpModal, LessonCard } from './ui/HelpUI';
import { EstimateHost } from './ui/EstimateDialog';
import { BackupsDialog } from './ui/BackupsDialog';
import { RoomMeasureHost } from './ui/RoomMeasureDialog';

export function App() {
  const viewMode = useEditor((s) => s.viewMode);
  const workspace = useEditor((s) => s.workspace);
  const fullscreen = useEditor((s) => s.fullscreen);
  useHotkeys();
  const ready = useAutosave();
  useEffect(initTools, []);
  useEffect(installDialogFocus, []);
  useEffect(() => {
    void initMyModules();
    void loadRoller();
    void initMyMaterials();
  }, []);

  return (
    <div className={`app ${fullscreen ? 'fullscreen' : ''} ${viewMode === '3d' ? 'mode-3d' : ''} ws-${workspace}`}>
      <Toolbar />
      <ModeBar />
      <div className="main">
        <ToolPalette />
        <CatalogDrawer />
        <div className="canvas-area">
          {viewMode === '3d' ? (
            <View3DArea />
          ) : viewMode === 'elevation' ? (
            <WallElevationArea />
          ) : (
            <>
              <PlanCanvas />
              <FloatingActions />
              <RebuildLegend />
            </>
          )}
          <CanvasCorner />
          <LayersFlyout />
          <FixtureOffer />
          <PipeOffer />
        </div>
        <SidePanel />
      </div>
      <StatusBar />
      <WarningsPopover />
      <SettingsModal />
      <ExportPngDialog />
      <ContextMenu />
      <KitchenWizard />
      <KitchenWizardBar />
      <KitchenPickBanner />
      <BrushStrip />
      <ToolStepStrip />
      <EstimateHost />
      <RoomMeasureHost />
      <HelpModal />
      <LessonCard />
      <StartScreen ready={ready} />
      <FirstRunOffer />
      <BackupsDialog />
      {/* вопрос — поверх любого окна, из которого он задан (последним: у всех окон один z-index) */}
      <DialogHost />
    </div>
  );
}
