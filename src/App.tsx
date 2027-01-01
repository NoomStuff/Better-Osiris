import { checkSessionAfterAuthError, retrySessionSettings } from "./lib/sessionStore";
import { useCallback, useEffect, useMemo, useRef, useState, type AnimationEvent, type CSSProperties } from "react";
import { AccessArrivalDialogs } from "./components/AccessArrivalDialogs";
import { AgendaView } from "./components/AgendaView";
import { AppToolbar } from "./components/AppToolbar";
import { GridView } from "./components/GridView";
import { ClassDrawer } from "./components/ClassDrawer";
import { HiddenDaysWarning, HiddenGridHoursWarning, SyncWarning, UnreadableClassesWarning } from "./components/WarningBanner";
import { WeekContentState } from "./components/WeekContentState";
import { ShortcutList } from "./components/ShortcutList";
import { SettingsDialog } from "./components/SettingsDialog";
import { WeekNavigator } from "./components/WeekNavigator";
import { WeeksAhead } from "./components/WeeksAhead";
import { NextUpCard } from "./components/NextUpCard";
import { PullToRefresh } from "./components/PullToRefresh";
import { useAppKeyboardShortcuts } from "./hooks/useAppKeyboardShortcuts";
import { getNextClassDay } from "./lib/agendaPolicy";
import { useAlertedClass } from "./hooks/useAlertedClass";
import { useAgendaState } from "./hooks/useAgendaState";
import { useAppUpdates } from "./hooks/useAppUpdates";
import { useOsirisTokenSettings } from "./hooks/useOsirisTokenSettings";
import { usePreferences } from "./hooks/preferences";
import { useRosterTimeZone } from "./hooks/useRosterTimeZone";
import type { GridDay } from "./hooks/useDayPager";
import { useDockedMobileBar } from "./hooks/useDockedMobileBar";
import { booleanCodec, usePersistentState } from "./hooks/usePersistentState";
import { useWeekDays } from "./hooks/useWeekDays";
import { useWeekScrollRestoration } from "./hooks/useWeekScrollRestoration";
import { useWeekSwipe } from "./hooks/useWeekSwipe";
import { applyDevClassStatusPreview } from "./lib/devStatusPreview";
import { useGridZoom } from "./hooks/useGridZoom";
import { useWeekNavigation } from "./hooks/useWeekNavigation";
import { useClock } from "./hooks/useClock";
import { useLiveTab } from "./hooks/useLiveTab";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { collectNextUpEntries, getBreakSuggestion } from "./lib/nextUp";
import { arePanelsDocked } from "./lib/dockedPanel";
import { restoredPageState } from "./lib/pageState";
import { dayLabel, getIsoWeekday, parseIsoDateToLocal, toDayKey } from "./lib/date";
import { getDisplayedWeekdays, getHiddenDaysWithClasses, getWeekdaysWithClasses } from "./lib/weekLayout";
import { countClassesOutsideGridHours, getRequiredGridHours, getSmartGridHours, mergeGridHourRanges } from "./lib/gridHours";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useAccessArrival } from "./hooks/useAccessArrival";
import { useSchoolLink } from "./hooks/useSchoolLink";
import { useTokenValidation } from "./hooks/useTokenValidation";
import type { Class, GridZoom, ViewMode } from "./types/weeks";
import "./styles/App.css";

type AppOverlay = { kind: "class"; id: string } | { kind: "settings" } | { kind: "week" } | { kind: "shortcuts" } | null;

const GRID_ZOOM_SCALE = { hour: 1, half: 2, quarter: 4 } as const satisfies Record<GridZoom, number>;
const HOUR_ROW_MIN_PX = 52;

export default function App() {
   const { agendaFoldingMode, phoneGridDays, devPreview, gridHours, setGridHours, setShownWeekdays, setViewMode, shownWeekdays, viewMode } = usePreferences();
   const appContentRef = useRef<HTMLElement>(null);
   const isBarDocked = useDockedMobileBar(appContentRef);
   const { gridZoom, animateGridHeight, changeGridZoom, handleGridHeightTransitionEnd } = useGridZoom(viewMode, restoredPageState?.gridZoom);
   const [overlay, setOverlay] = useState<AppOverlay>(null);
   const selectedClassId = overlay?.kind === "class" ? overlay.id : null;
   const isSettingsOpen = overlay?.kind === "settings";
   const clearClassSelection = useCallback(() => setOverlay((current) => (current?.kind === "class" ? null : current)), []);
   const [bearerTokenInput, setBearerTokenInput] = useState("");
   const [nextUpOpen, setNextUpOpen] = usePersistentState("roster-next-up-open", booleanCodec);
   const { timeOverride, statusPreviewMode } = devPreview;
   const perceivedNow = useClock(60_000, timeOverride);
   const isOnline = useOnlineStatus();
   const rosterTimeZone = useRosterTimeZone();
   const {
      settings: tokenSettings,
      hasBearerToken,
      isInitialLoading: isTokenSettingsLoading,
      initialLoadError: tokenSettingsLoadError,
      weeksResetKey,
      verifiedBatch,
   } = useOsirisTokenSettings();
   const {
      areInitialWeeksLoaded,
      canGoNext,
      canGoPrevious,
      data,
      fetchedAt,
      error,
      initialWeeks,
      knownWeeks,
      homeWeekOffset,
      lastSuccessfulResetKey,
      isWeekNavigable,
      weekNotReturned,
      loading,
      retryAt,
      retrying,
      refreshing,
      refresh,
      title,
      weekOffset,
      weekStart,
      anchor,
      transition: weekTransitionDirection,
      setTransition: setWeekTransitionDirection,
      homeRevision,
      announcement: weekAnnouncement,
      selectWeek,
      goPreviousWeek,
      goNextWeek,
      goHome,
      goToWeek,
   } = useWeekNavigation(
      {
         enabled: !isTokenSettingsLoading && hasBearerToken && rosterTimeZone.isKnown,
         clearCache: !isTokenSettingsLoading && !hasBearerToken,
         contextId: tokenSettings?.contextId ?? null,
         resetKey: weeksResetKey,
         verifiedBatch,
         shownWeekdays,
         timeZone: rosterTimeZone.declaredTimeZone,
      },
      clearClassSelection,
      restoredPageState?.week
   );
   const nextClassDay = useMemo(
      () => (rosterTimeZone.isKnown ? getNextClassDay(knownWeeks, perceivedNow) : null),
      [knownWeeks, perceivedNow, rosterTimeZone.isKnown]
   );
   const perceivedDayKey = rosterTimeZone.isKnown ? toDayKey(perceivedNow) : null;
   const perceivedDay = useMemo(() => (perceivedDayKey ? parseIsoDateToLocal(perceivedDayKey) : null), [perceivedDayKey]);
   const displayedData = useMemo(() => applyDevClassStatusPreview(data, statusPreviewMode), [data, statusPreviewMode]);
   // Grid rows are the same hours every week, so the grid keeps its scroll position across weeks.
   useWeekScrollRestoration(viewMode === "grid" ? "grid" : weekStart && `agenda-${weekStart}`, displayedData !== null);
   const previewedWeeks = useMemo(
      () => (statusPreviewMode === "none" ? knownWeeks : knownWeeks.flatMap((week) => applyDevClassStatusPreview(week, statusPreviewMode) ?? [])),
      [knownWeeks, statusPreviewMode]
   );
   const nextUpEntries = useMemo(() => collectNextUpEntries(previewedWeeks), [previewedWeeks]);
   const breakSuggestion = useMemo(
      () => (rosterTimeZone.isKnown ? getBreakSuggestion(previewedWeeks, perceivedNow) : null),
      [previewedWeeks, perceivedNow, rosterTimeZone.isKnown]
   );
   useLiveTab(nextUpEntries, timeOverride);
   const errorDetail = useMemo(() => {
      if (!error) {
         return "";
      }

      if (error.isAuthRelated && tokenSettings?.hasCustomToken) {
         return error.savedTokenExpired ? "Your bearer token probably expired." : "OSIRIS rejected your bearer token.";
      }

      return error.detail;
   }, [error, tokenSettings?.hasCustomToken]);

   const {
      pending: isTokenValidationPending,
      successfulKey: successfulTokenValidationKey,
      status: tokenValidationStatus,
      failedSchool,
      submit: submitBearerToken,
      saveIncoming,
      clearFailure: clearTokenValidationFailure,
   } = useTokenValidation(hasBearerToken, error, lastSuccessfulResetKey, weeksResetKey);
   useSchoolLink(tokenSettings);
   const arrival = useAccessArrival(tokenSettings, saveIncoming);
   useEffect(() => {
      if (successfulTokenValidationKey === null) return;
      const timer = window.setTimeout(() => setBearerTokenInput(""), 0);
      return () => window.clearTimeout(timer);
   }, [successfulTokenValidationKey]);

   useEffect(() => {
      if (error?.isAuthRelated) void checkSessionAfterAuthError();
   }, [error?.isAuthRelated]);

   const isEmptyWeek = displayedData?.classes.length === 0;
   const hasBlankWeekUnderlay = !displayedData || isEmptyWeek;
   const visibleWeekdays = getDisplayedWeekdays(displayedData, shownWeekdays);
   const visibleAgendaFoldingMode = hasBlankWeekUnderlay && agendaFoldingMode !== "single" ? "all" : agendaFoldingMode;
   const { allDays, visibleDays } = useWeekDays(displayedData, weekOffset, perceivedDay, visibleWeekdays);
   const { animateAgenda, collapseAllDays, expandAllDays, expandedOverrides, toggleDay, visibleExpandedDays } = useAgendaState(
      visibleDays,
      perceivedDay,
      visibleAgendaFoldingMode,
      weekOffset === homeWeekOffset,
      nextClassDay,
      { weekOffset, homeRevision, foldingPreference: agendaFoldingMode },
      restoredPageState?.openDays
   );

   const hiddenDays = useMemo(() => getHiddenDaysWithClasses(allDays, shownWeekdays), [allDays, shownWeekdays]);
   const smartWeekdays = useMemo(() => getWeekdaysWithClasses(initialWeeks), [initialWeeks]);
   const smartGridHours = useMemo(() => getSmartGridHours(initialWeeks), [initialWeeks]);
   const requiredGridHours = useMemo(() => getRequiredGridHours(visibleDays), [visibleDays]);
   const expandedGridHours = useMemo(() => (requiredGridHours ? mergeGridHourRanges(gridHours, requiredGridHours) : null), [gridHours, requiredGridHours]);
   const hiddenGridClassCount = useMemo(() => countClassesOutsideGridHours(visibleDays, gridHours), [gridHours, visibleDays]);

   const showHiddenDays = useCallback(() => {
      setShownWeekdays((current) => [...new Set([...current, ...hiddenDays.map((day) => getIsoWeekday(day.key))])].sort((a, b) => a - b));
   }, [hiddenDays, setShownWeekdays]);

   const showHiddenGridClasses = useCallback(() => {
      if (expandedGridHours) {
         setGridHours(expandedGridHours);
      }
   }, [expandedGridHours, setGridHours]);

   const selectedClass: Class | null = useMemo(() => {
      if (!selectedClassId) {
         return null;
      }

      // The next-up card can point at a class outside the week being viewed, so fall back to every cached week.
      return (
         displayedData?.classes.find((schoolClass) => schoolClass.id === selectedClassId) ??
         previewedWeeks.flatMap((week) => week.classes).find((schoolClass) => schoolClass.id === selectedClassId) ??
         null
      );
   }, [displayedData, previewedWeeks, selectedClassId]);

   const selectClass = useCallback((schoolClass: Class) => {
      setOverlay({ kind: "class", id: schoolClass.id });
   }, []);

   const { alertedClassId, clearAlertedClass } = useAlertedClass();
   const alertedWeek = alertedClassId ? previewedWeeks.find((week) => week.classes.some((schoolClass) => schoolClass.id === alertedClassId)) : undefined;
   const alertedOffset = alertedWeek?.week.offset;
   useEffect(() => {
      // Startup still picks the home week, which would close a class opened before it.
      if (!alertedClassId || alertedOffset === undefined || homeRevision === 0) return;
      const timer = window.setTimeout(() => {
         selectWeek(alertedOffset);
         setOverlay({ kind: "class", id: alertedClassId });
         clearAlertedClass();
      }, 0);
      return () => window.clearTimeout(timer);
   }, [alertedClassId, alertedOffset, clearAlertedClass, homeRevision, selectWeek]);

   const hasOpenOverlay = arrival.isOpen || (overlay?.kind === "class" ? selectedClass !== null : overlay !== null);
   const gridDayRef = useRef<GridDay | null>(restoredPageState?.gridDay ?? null);
   useAppUpdates({
      isBusy: hasOpenOverlay || arrival.isBusy || alertedClassId !== null || bearerTokenInput !== "" || isTokenValidationPending,
      getPageState: () => ({
         week: anchor && homeRevision > 0 ? { offset: weekOffset, anchor } : null,
         openDays: [...expandedOverrides],
         gridDay: gridDayRef.current,
         gridZoom,
      }),
   });
   const gridPagerRef = useWeekSwipe(appContentRef, !hasOpenOverlay, goPreviousWeek, goNextWeek);

   const handleWeekTransitionEnd = useCallback(
      (event: AnimationEvent<HTMLElement>) => {
         if (event.currentTarget === event.target) setWeekTransitionDirection("settled");
      },
      [setWeekTransitionDirection]
   );

   const changeViewMode = useCallback(
      (nextViewMode: ViewMode) => {
         setWeekTransitionDirection("default");
         setViewMode(nextViewMode);
      },
      [setViewMode, setWeekTransitionDirection]
   );

   const openSettings = useCallback(() => {
      setOverlay({ kind: "settings" });
   }, []);

   const openWeeksAhead = useCallback(() => setOverlay({ kind: "week" }), []);
   const openShortcuts = useCallback(() => setOverlay({ kind: "shortcuts" }), []);
   const closeOverlay = useCallback(() => setOverlay(null), []);

   useAppKeyboardShortcuts({
      enabled: !hasOpenOverlay,
      viewMode,
      gridZoom,
      weekOffset,
      canGoPrevious,
      canGoNext,
      isWeekNavigable,
      goPreviousWeek,
      goNextWeek,
      goCurrentWeek: goHome,
      changeViewMode,
      changeGridZoom,
      expandAllAgenda: expandAllDays,
      collapseAllAgenda: collapseAllDays,
      openSettings,
      openWeeksAhead,
      openShortcuts,
      goToWeek,
   });

   const hasDisplayedData = Boolean(displayedData);
   const isRefreshing = refreshing || retrying || (isTokenSettingsLoading && hasDisplayedData && !tokenSettingsLoadError);
   const hasSyncWarning = hasDisplayedData && (!isOnline || Boolean(error) || Boolean(tokenSettingsLoadError) || Boolean(rosterTimeZone.configError));
   const renewal = tokenSettings && {
      school: tokenSettings.school,
      isSaving: tokenValidationStatus === "checking",
      onPaste: async (text: string) => {
         // Settings say what went wrong and hold everything that can fix it.
         if (await submitBearerToken(text, tokenSettings.school)) openSettings();
      },
      onPasteByHand: openSettings,
   };
   const hasTokenAccessError = Boolean(error?.isAuthRelated && !data);
   const shouldShowTokenEntry = !isTokenSettingsLoading && (!hasBearerToken || isTokenValidationPending || hasTokenAccessError);
   const hasBlockingTokenState = isTokenSettingsLoading ? !hasDisplayedData : shouldShowTokenEntry;
   const hasOverlayUnderlay = hasBlockingTokenState || loading || (Boolean(error) && !data) || hasBlankWeekUnderlay;
   const visibleGridZoom = hasOverlayUnderlay ? "hour" : gridZoom;
   const frameGridZoom = viewMode === "grid" ? visibleGridZoom : gridZoom;
   const gridZoomScale = GRID_ZOOM_SCALE[visibleGridZoom];
   const frameStyle = {
      "--grid-zoom": gridZoomScale,
      "--grid-min-height": `${(gridHours[1] - gridHours[0]) * HOUR_ROW_MIN_PX * gridZoomScale}px`,
   } as CSSProperties;

   return (
      <div className="shell">
         <div className="mobile-bottom-bar" data-docked={isBarDocked}>
            <AppToolbar
               viewMode={viewMode}
               gridZoom={gridZoom}
               isRefreshing={isRefreshing}
               onChangeView={changeViewMode}
               onChangeGridZoom={changeGridZoom}
               onExpandAllAgenda={expandAllDays}
               onCollapseAllAgenda={collapseAllDays}
               onOpenSettings={openSettings}
               onOpenWeeksAhead={openWeeksAhead}
               canOpenWeeksAhead={rosterTimeZone.isKnown}
            />

            <WeekNavigator
               title={title}
               weekOffset={weekOffset}
               homeWeekOffset={homeWeekOffset}
               onPreviousWeek={goPreviousWeek}
               onNextWeek={goNextWeek}
               onCurrentWeek={goHome}
               canGoPrevious={canGoPrevious}
               canGoNext={canGoNext}
            />
         </div>

         <main className="app-content" ref={appContentRef}>
            {hasSyncWarning ? (
               <SyncWarning
                  fetchedAt={fetchedAt}
                  isOnline={isOnline}
                  errorDetail={error ? errorDetail : null}
                  renewal={error?.isAuthRelated ? renewal : null}
                  onRetry={() => {
                     if (tokenSettingsLoadError) retrySessionSettings();
                     if (rosterTimeZone.configError) rosterTimeZone.retry();
                     if (error) refresh();
                  }}
               />
            ) : null}
            {displayedData?.unreadable ? <UnreadableClassesWarning week={displayedData} /> : null}
            {hiddenDays.length > 0 ? <HiddenDaysWarning labels={hiddenDays.map((day) => dayLabel.format(day.date))} onShow={showHiddenDays} /> : null}
            {viewMode === "grid" && expandedGridHours && hiddenGridClassCount > 0 ? (
               <HiddenGridHoursWarning count={hiddenGridClassCount} targetRange={expandedGridHours} onShow={showHiddenGridClasses} />
            ) : null}

            {/* Floating free of both views: the strip anchors to the content frame's top edge without occupying layout space. */}
            {rosterTimeZone.isKnown ? (
               <NextUpCard
                  entries={nextUpEntries}
                  breakSuggestion={breakSuggestion}
                  timeOverride={timeOverride}
                  isOpen={nextUpOpen}
                  onChangeOpen={setNextUpOpen}
                  onSelectClass={selectClass}
               />
            ) : null}

            <section
               className={`app-content-frame app-content-frame--${viewMode} app-content-frame--zoom-${frameGridZoom} view-enter`}
               data-blank-week-underlay={hasBlankWeekUnderlay}
               data-roster-underlay={hasOverlayUnderlay ? "overlay" : "live"}
               data-week-transition={weekTransitionDirection}
               data-zoom-animate={animateGridHeight}
               onAnimationEnd={handleWeekTransitionEnd}
               onTransitionEnd={handleGridHeightTransitionEnd}
               style={frameStyle}
               key={`${viewMode}-${weekOffset}`}
            >
               {rosterTimeZone.isKnown ? (
                  <ErrorBoundary variant="view">
                     {viewMode === "agenda" ? (
                        <AgendaView
                           inert={hasOverlayUnderlay}
                           days={visibleDays}
                           expandedDays={visibleExpandedDays}
                           animate={animateAgenda}
                           now={perceivedNow}
                           timeOverride={timeOverride}
                           onToggleDay={toggleDay}
                           onSelectClass={selectClass}
                        />
                     ) : (
                        <GridView
                           inert={hasOverlayUnderlay}
                           entered={weekTransitionDirection}
                           pagerRef={gridPagerRef}
                           squishDays={phoneGridDays === "squish"}
                           dayRef={gridDayRef}
                           days={visibleDays}
                           hours={gridHours}
                           zoom={visibleGridZoom}
                           now={perceivedNow}
                           selectedClassId={selectedClassId}
                           onSelectClass={selectClass}
                        />
                     )}
                  </ErrorBoundary>
               ) : null}
               <WeekContentState
                  rosterTimeZone={rosterTimeZone}
                  isTokenSettingsLoading={isTokenSettingsLoading}
                  tokenSettingsLoadError={tokenSettingsLoadError}
                  shouldShowTokenEntry={shouldShowTokenEntry}
                  tokenValidationStatus={tokenValidationStatus}
                  bearerTokenInput={bearerTokenInput}
                  onTokenChange={(token) => {
                     setBearerTokenInput(token);
                     clearTokenValidationFailure();
                  }}
                  failedSchool={failedSchool}
                  onTokenSubmit={(text, school) => void submitBearerToken(text, school)}
                  loading={loading}
                  error={error}
                  errorDetail={errorDetail}
                  retryAt={retryAt}
                  retrying={retrying}
                  refresh={refresh}
                  weekNotReturned={weekNotReturned}
                  displayedData={displayedData}
               />
            </section>
         </main>

         {overlay?.kind === "week" && rosterTimeZone.isKnown ? (
            <WeeksAhead
               weeks={previewedWeeks}
               shownWeekdays={shownWeekdays}
               selectedOffset={weekOffset}
               now={perceivedNow}
               onClose={closeOverlay}
               onSelect={(offset) => {
                  if (!arePanelsDocked()) setOverlay(null);
                  selectWeek(offset, offset < weekOffset ? "previous" : "next");
               }}
               onSelectClass={({ schoolClass, weekOffset: foundWeek }) => {
                  goToWeek(foundWeek, foundWeek < weekOffset ? "previous" : "next");
                  selectClass(schoolClass);
               }}
            />
         ) : null}
         {overlay?.kind === "shortcuts" ? <ShortcutList onClose={closeOverlay} /> : null}
         <PullToRefresh
            regionRef={appContentRef}
            enabled={!hasOpenOverlay && hasBearerToken}
            isRefreshing={isRefreshing}
            savedAt={hasDisplayedData && !hasSyncWarning ? fetchedAt : 0}
            onRefresh={refresh}
         />
         <ClassDrawer schoolClass={selectedClass} onClose={closeOverlay} />
         <SettingsDialog
            isOpen={isSettingsOpen}
            onClose={closeOverlay}
            onOpenShortcuts={openShortcuts}
            onTokenDraftChange={clearTokenValidationFailure}
            onSaveToken={submitBearerToken}
            isSmartDaysReady={areInitialWeeksLoaded}
            smartWeekdays={smartWeekdays}
            smartGridHours={smartGridHours}
            successfulTokenValidationKey={successfulTokenValidationKey}
            tokenValidationStatus={tokenValidationStatus}
            failedSchool={failedSchool}
         />
         <AccessArrivalDialogs arrival={arrival} />
         <div role="status" className="visually-hidden">
            {weekAnnouncement}
         </div>
      </div>
   );
}
