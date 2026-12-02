import React, { useState } from 'react';
import AtelierStage from './stage/AtelierStage.jsx';
import DevJumpBar from './stage/DevJumpBar.jsx';
import S00Hero from './screens/S00Hero.jsx';
import S01Login from './screens/S01Login.jsx';
import S02Library from './screens/S02Library.jsx';
import S03Source from './screens/S03Source.jsx';
import S04Config from './screens/S04Config.jsx';
import { normalizeVersions } from './screens/s04ConfigModel.js';
import S05Progress from './screens/S05Progress.jsx';
import {
  createMockReadinessPayload,
  normalizeS05Scenario,
} from './screens/s05MirroringModel.js';
import S05CompleteSummary from './screens/S05CompleteSummary.jsx';
import { getNavDirection } from './styles/motionTokens.js';

function readInitialConfig() {
  if (typeof window === 'undefined') {
    return {
      screen: 'S00',
      versions: 2,
      scenario: 'script',
      mode: 'uploaded',
      loginState: 'default',
      empty: false,
      modal: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const rawScreen = (params.get('screen') || 'S00').toUpperCase();
  const validScreens = new Set(['S00', 'S01', 'S02', 'S03', 'S04', 'S05', 'SUMMARY']);
  const screen = validScreens.has(rawScreen) ? rawScreen : 'S00';
  const versions = normalizeVersions(params.get('versions') ?? 2);
  const scenario = normalizeS05Scenario(params.get('scenario') || 'script');
  const mode = params.get('mode') || 'uploaded';
  const loginState = params.get('state') || 'default';
  const empty = params.get('empty') === '1';
  const modal = params.get('modal') === '1';
  return { screen, versions, scenario, mode, loginState, empty, modal };
}

export default function App() {
  const initial = readInitialConfig();

  const [screen, setScreen] = useState(initial.screen);
  const [direction, setDirection] = useState(1);
  const [navigation, setNavigation] = useState({ from: null, instant: false });
  const [replayNonce, setReplayNonce] = useState(0);
  const [numVersions, setNumVersions] = useState(initial.versions);
  const [s05Scenario, setS05Scenario] = useState(initial.scenario);
  const [s05Readiness, setS05Readiness] = useState({ isReady: false });
  const [s03Mode, setS03Mode] = useState(initial.mode);
  const [examMeta, setExamMeta] = useState({
    title: 'Ôn tập Đại số',
    fileName: 'De_on_tap_Dai_so.docx',
    questionCount: 5,
  });
  const [reviewSummary, setReviewSummary] = useState({
    readyPerVersion: 3,
    doneCount: initial.versions * 3,
    totalCount: initial.versions * 5,
  });

  function navigate(targetScreen, options = {}) {
    setNavigation({ ...options, from: screen, instant: Boolean(options.instant) });
    setDirection(getNavDirection(screen, targetScreen));
    setS05Readiness({ isReady: false });
    setScreen(targetScreen);
    setReplayNonce((n) => n + 1);
  }

  function renderScreen() {
    if (screen === 'S00') {
      return <S00Hero key={`s00-${replayNonce}`} onNext={() => navigate('S01')} />;
    }
    if (screen === 'S01') {
      return (
        <S01Login
          key={`s01-${replayNonce}`}
          initialState={initial.loginState}
          onBack={() => navigate('S00')}
          onLoginSuccess={(options) => navigate('S02', options)}
        />
      );
    }
    if (screen === 'S02') {
      return (
        <S02Library
          key={`s02-${replayNonce}`}
          initialEmpty={initial.empty}
          arrival={navigation.from === 'S01'}
          onCreateNew={(options) => {
            setS03Mode('direct');
            navigate('S03', options);
          }}
          onOpenExam={(exam, options) => {
            setExamMeta({
              title: exam.title,
              fileName: exam.sourceFileName,
              questionCount: exam.questionCount,
            });
            setS03Mode('uploaded');
            navigate('S03', options);
          }}
          onNavigate={navigate}
        />
      );
    }
    if (screen === 'S03') {
      return (
        <S03Source
          key={`s03-${replayNonce}`}
          initialExamTitle={examMeta.title}
          initialFileName={examMeta.fileName}
          initialMode={s03Mode}
          onBackToLibrary={() => navigate('S02')}
          onConfirmSource={({ examTitle, fileName, questionCount }, options) => {
            setExamMeta({ title: examTitle, fileName, questionCount });
            navigate('S04', options);
          }}
        />
      );
    }
    if (screen === 'S04') {
      return (
        <S04Config
          key={`s04-${replayNonce}`}
          numVersions={numVersions}
          fileName={examMeta.fileName}
          questionCount={examMeta.questionCount}
          initialModalOpen={initial.modal}
          onSelectVersions={(n) => setNumVersions(n)}
          onBackToLibrary={() => navigate('S02')}
          onStartGeneration={(n) => {
            setNumVersions(n);
            setS05Scenario('script');
            setS05Readiness({ isReady: false });
            navigate('S05');
          }}
        />
      );
    }
    if (screen === 'S05') {
      return (
        <S05Progress
          key={`s05-${replayNonce}`}
          numVersions={numVersions}
          questionCount={examMeta.questionCount}
          scenario={s05Scenario}
          readiness={s05Readiness}
          onBackToLibrary={() => navigate('S02')}
          onReadyForReview={({ readyPerVersion, doneCount, totalCount }) => {
            setReviewSummary({ readyPerVersion, doneCount, totalCount });
            navigate('SUMMARY');
          }}
        />
      );
    }
    return (
      <S05CompleteSummary
        key={`summary-${replayNonce}`}
        examTitle={examMeta.title}
        numVersions={numVersions}
        readyPerVersion={reviewSummary.readyPerVersion}
        doneCount={reviewSummary.doneCount}
        totalCount={reviewSummary.totalCount}
        onBackToProgress={() => navigate('S05')}
        onBackToLibrary={() => navigate('S02')}
      />
    );
  }

  return (
    <>
      <AtelierStage
        screen={screen}
        screenKey={`${screen}-${replayNonce}`}
        direction={direction}
        navigation={navigation}
        navState={{ screen, numVersions }}
        onNavigate={navigate}
      >
        {renderScreen()}
      </AtelierStage>

      <DevJumpBar
        screen={screen}
        numVersions={numVersions}
        s05Scenario={s05Scenario}
        onNavigate={navigate}
        onSelectVersions={(n) => setNumVersions(n)}
        onSelectScenario={(sc) => {
          setS05Readiness({ isReady: false });
          setS05Scenario(normalizeS05Scenario(sc));
        }}
        onTriggerS05Ready={() =>
          setS05Readiness(createMockReadinessPayload(numVersions, examMeta.questionCount))
        }
        onReplay={() => {
          setS05Readiness({ isReady: false });
          setReplayNonce((n) => n + 1);
        }}
      />
    </>
  );
}
