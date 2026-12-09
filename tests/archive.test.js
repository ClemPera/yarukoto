import { loadApp, getState, click, plain, setConfirm } from "./helpers/dom.js";

function makeTask(id, title, type, extra = {}) {
  return {
    id,
    title,
    type,
    priority: "normal",
    createdAt: "2026-03-15",
    completed: false,
    completions: [],
    archived: false,
    archivedAt: null,
    ...extra,
  };
}

function seed(tasks, options = {}) {
  return loadApp({
    storage: { version: 2, tasks, settings: { resetMinutes: 0, introSeen: true } },
    ...options,
  });
}

function row(doc, list, id) {
  return doc.querySelector(`#${list} [data-id="${id}"]`);
}

function archivedIds(dom) {
  return plain(getState(dom))
    .tasks.filter((t) => t.archived)
    .map((t) => t.id);
}

function saved(dom) {
  return JSON.parse(dom.window.localStorage.getItem("yarukoto-data"));
}

describe("archive button", () => {
  it("is offered on daily and pending today tasks, but not completed today tasks", () => {
    const dom = seed([
      makeTask("d", "Daily habit", "daily"),
      makeTask("t", "Pending one-off", "today"),
      makeTask("done", "Finished one-off", "today", {
        completed: true,
        completions: ["2026-03-15"],
      }),
    ]);
    const doc = dom.window.document;

    const dailyButton = row(doc, "daily-list", "d").querySelector(".task-archive");
    const todayButton = row(doc, "today-list", "t").querySelector(".task-archive");
    expect(dailyButton).not.toBeNull();
    expect(todayButton).not.toBeNull();
    expect(dailyButton.getAttribute("aria-label")).toBe('Archive "Daily habit"');
    expect(todayButton.getAttribute("aria-label")).toBe('Archive "Pending one-off"');

    expect(row(doc, "today-list", "done").querySelector(".task-archive")).toBeNull();
  });

  it("does nothing when archiving a completed today task through the helper", () => {
    const dom = seed([
      makeTask("done", "Finished one-off", "today", {
        completed: true,
        completions: ["2026-03-15"],
      }),
    ]);

    dom.window.archiveTask("done");

    expect(plain(getState(dom)).tasks[0].archived).toBe(false);
    expect(plain(getState(dom)).tasks[0].archivedAt).toBeNull();
  });
});

describe("archiving", () => {
  it("hides the task, records the archive day and persists, immediately under reduced motion", () => {
    const dom = seed([makeTask("d", "Daily habit", "daily")], { reducedMotion: true });
    const doc = dom.window.document;

    click(row(doc, "daily-list", "d").querySelector(".task-archive"));

    expect(row(doc, "daily-list", "d")).toBeNull();
    const task = plain(getState(dom)).tasks[0];
    expect(task.archived).toBe(true);
    expect(task.archivedAt).toBe("2026-03-15");
    expect(saved(dom).tasks[0].archived).toBe(true);
    expect(doc.getElementById("archive-empty").hidden).toBe(true);
    expect(doc.querySelector('#archive-list [data-id="d"]')).not.toBeNull();
  });

  it("keeps the task until the row-exit animation ends", () => {
    const dom = seed([makeTask("d", "Daily habit", "daily")]);
    const doc = dom.window.document;
    const taskRow = row(doc, "daily-list", "d");

    click(taskRow.querySelector(".task-archive"));

    expect(taskRow.classList.contains("row-exit")).toBe(true);
    expect(archivedIds(dom)).toEqual([]);

    taskRow.dispatchEvent(new dom.window.Event("animationend"));

    expect(archivedIds(dom)).toEqual(["d"]);
    expect(row(doc, "daily-list", "d")).toBeNull();
  });
});

describe("archive panel", () => {
  it("toggles from the footer and closes the other panels", () => {
    const dom = seed([makeTask("d", "Daily habit", "daily")]);
    const doc = dom.window.document;
    const archivePanel = doc.getElementById("archive-panel");
    const archiveToggle = doc.getElementById("archive-toggle");

    expect(archivePanel.hidden).toBe(true);
    click(archiveToggle);
    expect(archivePanel.hidden).toBe(false);
    expect(archiveToggle.getAttribute("aria-expanded")).toBe("true");

    click(doc.getElementById("history-toggle"));
    expect(archivePanel.hidden).toBe(true);
    expect(archiveToggle.getAttribute("aria-expanded")).toBe("false");
    expect(doc.getElementById("history-panel").hidden).toBe(false);
  });

  it("shows an empty note, then lists archived tasks with their type", () => {
    const dom = seed([makeTask("d", "Daily habit", "daily")], { reducedMotion: true });
    const doc = dom.window.document;
    expect(doc.getElementById("archive-empty").hidden).toBe(false);

    click(row(doc, "daily-list", "d").querySelector(".task-archive"));

    expect(doc.getElementById("archive-empty").hidden).toBe(true);
    const item = doc.querySelector('#archive-list [data-id="d"]');
    const buttons = Array.from(item.querySelectorAll(".archive-action"));
    expect(item.querySelector(".archive-title").firstChild.textContent).toBe("Daily habit");
    expect(item.querySelector(".archive-type").textContent).toBe("daily");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      'Unarchive "Daily habit"',
      'Delete "Daily habit" permanently',
    ]);
    expect(buttons.map((button) => button.textContent)).toEqual(["unarchive", "delete"]);
  });

  it("unarchives a daily task back into the Daily list", () => {
    const dom = seed([
      makeTask("d", "Daily habit", "daily", { archived: true, archivedAt: "2026-03-14" }),
    ]);
    const doc = dom.window.document;
    expect(row(doc, "daily-list", "d")).toBeNull();

    click(doc.querySelector('#archive-list [data-id="d"] .archive-action'));

    const task = plain(getState(dom)).tasks[0];
    expect(task.archived).toBe(false);
    expect(task.archivedAt).toBeNull();
    expect(row(doc, "daily-list", "d")).not.toBeNull();
    expect(doc.querySelector('#archive-list [data-id="d"]')).toBeNull();
    expect(saved(dom).tasks[0].archived).toBe(false);
  });

  it("permanently deletes an archived task only after confirmation", () => {
    const dom = seed([
      makeTask("d", "Daily habit", "daily", { archived: true, archivedAt: "2026-03-14" }),
    ]);
    const doc = dom.window.document;
    setConfirm(dom, false);

    click(doc.querySelector('#archive-list [data-id="d"] .archive-action-danger'));
    expect(plain(getState(dom)).tasks).toHaveLength(1);
    expect(dom.window.__confirmMessages[0]).toContain("permanently destroys");

    setConfirm(dom, true);
    click(doc.querySelector('#archive-list [data-id="d"] .archive-action-danger'));
    expect(plain(getState(dom)).tasks).toHaveLength(0);
    expect(saved(dom).tasks).toEqual([]);
  });
});

describe("delete warning", () => {
  it("tells the user deletion destroys history and to archive instead", () => {
    const dom = seed([makeTask("d", "Daily habit", "daily")]);
    const doc = dom.window.document;
    setConfirm(dom, false);

    click(row(doc, "daily-list", "d").querySelector(".task-delete"));

    expect(dom.window.__confirmMessages).toHaveLength(1);
    const message = dom.window.__confirmMessages[0];
    expect(message).toContain('Delete "Daily habit"?');
    expect(message).toContain("history and activity");
    expect(message).toContain("Use Archive instead");
  });

  it("does not suggest archiving a completed today task", () => {
    const dom = seed([
      makeTask("done", "Finished one-off", "today", {
        completed: true,
        completions: ["2026-03-15"],
      }),
    ]);
    const doc = dom.window.document;
    setConfirm(dom, false);

    click(row(doc, "today-list", "done").querySelector(".task-delete"));

    const message = dom.window.__confirmMessages[0];
    expect(message).toContain("history and activity");
    expect(message).not.toContain("Use Archive instead");
  });
});

describe("history and activity", () => {
  it("leaves archived daily habits out of the history dots", () => {
    const dom = seed([
      makeTask("active", "Active habit", "daily", { completions: ["2026-03-14"] }),
      makeTask("archived", "Archived habit", "daily", {
        archived: true,
        archivedAt: "2026-03-13",
        completions: ["2026-03-14"],
      }),
    ]);
    const doc = dom.window.document;
    const titles = Array.from(doc.querySelectorAll("#history-daily .habit-history-title")).map(
      (title) => title.textContent
    );

    expect(titles).toEqual(["Active habit"]);
  });

  it("hides the 7-day block when every habit is archived", () => {
    const dom = seed([
      makeTask("archived", "Archived habit", "daily", {
        archived: true,
        archivedAt: "2026-03-13",
      }),
    ]);
    const doc = dom.window.document;

    expect(doc.getElementById("history-daily-block").hidden).toBe(true);
    expect(doc.getElementById("activity-toggle").hidden).toBe(false);
  });

  it("keeps archived habits in the Activity filter and past completions", () => {
    const dom = seed([
      makeTask("archived", "Archived habit", "daily", {
        archived: true,
        archivedAt: "2026-03-13",
        completions: ["2026-03-14"],
      }),
    ]);
    const doc = dom.window.document;

    click(doc.getElementById("activity-toggle"));

    const options = Array.from(doc.querySelectorAll("#activity-filter option"));
    expect(options.map((option) => option.textContent)).toEqual([
      "All tasks",
      "Archived habit (archived)",
    ]);
  });

  it("stops counting a habit from the day after it was archived", () => {
    const dom = seed([]);
    const tasks = [
      makeTask("active", "Active", "daily", { createdAt: "2026-01-01" }),
      makeTask("archived", "Archived", "daily", {
        createdAt: "2026-01-01",
        archived: true,
        archivedAt: "2026-03-15",
        completions: ["2026-03-14", "2026-03-20"],
      }),
    ];

    expect(dom.window.activityCellInfo("2026-03-14", tasks, null).level).toBe(2);
    expect(dom.window.activityCellInfo("2026-03-20", tasks, null).level).toBe(0);
    expect(dom.window.activityCellInfo("2026-03-20", tasks, tasks[1]).level).toBe(4);
  });
});

describe("data compatibility", () => {
  it("loads older tasks without archive fields and upgrades the stored version", () => {
    const dom = loadApp({
      storage: {
        version: 1,
        tasks: [
          {
            id: "old",
            title: "Old habit",
            type: "daily",
            priority: "normal",
            createdAt: "2026-03-01",
            completed: false,
            completions: [],
          },
        ],
        settings: { resetMinutes: 0, introSeen: true },
      },
    });
    const doc = dom.window.document;

    expect(saved(dom).version).toBe(2);
    expect(saved(dom).tasks[0].archived).toBe(false);
    expect(saved(dom).tasks[0].archivedAt).toBeNull();
    expect(row(doc, "daily-list", "old")).not.toBeNull();
  });
});
