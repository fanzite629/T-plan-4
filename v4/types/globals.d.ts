// Globals shared by the page scripts. The scripts are plain files loaded in order by index.html
// (and some are also required by the Node tests), so they meet through these names.
// Types are deliberately loose for now: the type check catches misspelt names, wrong argument
// counts and similar slips, and the shapes can be tightened file by file later.

interface TPlanGlobals {
  TPlanApp: any;
  TPlanCore: any;
  TPlanCoreParts: Array<(core: any) => void>;
  TPlanTimetable: any;
  TPlanAgent: any;
  TPlanFiles: any;
  TPlanProviders: any;
  TPlanPlatform: any;
  TPlanWorkspace: any;
  TPlanOnboarding: any;
  TPlanTimetableUI: any;
  TPlanStudioUI: any;
  pdfjsWorker: any;
  chrome: any;
  documentPictureInPicture: any;
}
interface Window extends TPlanGlobals {}
// UMD wrappers receive `globalThis` as `root`.
declare var TPlanCoreParts: TPlanGlobals['TPlanCoreParts'];
declare var TPlanCore: any;
declare var TPlanTimetable: any;
declare var TPlanAgent: any;
declare var TPlanProviders: any;
declare var TPlanWorkspace: any;
// CommonJS, for the files the Node tests require.
declare var module: any;
declare function require(id: string): any;
