import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Ellipsis, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { drawingScheduleAPI, safetyProjectsAPI } from '../services/api';
import './DrawingRegisterPage.css';
import './DrawingSchedulePage.css';

const statuses = ['Planned', 'In progress', 'In review', 'Completed'];
const tabs = ['Upcoming', 'Completed', 'All drawings'];
const dateFormat = new Intl.DateTimeFormat('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function ScheduleForm({ row, builders, registerEntries, busy, error, onClose, onSave }) {
    const originalBuilder = builders.find(builder => builder.projects.some(project => project.id === row?.project_id));
    const [builderId, setBuilderId] = useState(originalBuilder?.id ?? '');
    const [projectId, setProjectId] = useState(row?.project_id ?? '');
    const [isRevision, setIsRevision] = useState(Boolean(row?.revision_source_id));
    const [sourceId, setSourceId] = useState(row?.revision_source_id ?? '');
    const [design, setDesign] = useState(row?.design ?? '');
    const sources = registerEntries.filter(entry => entry.projectId === projectId);
    const source = sources.find(entry => entry.id === sourceId);
    const retainedSource = !source && sourceId && sourceId === row?.revision_source_id && projectId === row.project_id;
    const projects = builders.find(builder => builder.id === builderId)?.projects ?? [];
    const preserveSite = row && !projects.some(project => project.id === row.project_id);

    function submit(event) {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        onSave({
            projectId, design: design.trim(), dateRequired: fields.get('dateRequired'),
            revisionSourceId: isRevision ? sourceId : null,
            status: fields.get('status'), revision: fields.get('revision').trim(),
        });
    }

    return (
        <div className="register-modal-backdrop" onKeyDown={event => event.key === 'Escape' && !busy && onClose()}>
            <form className="drawing-register-modal schedule-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-form-title" onSubmit={submit}>
                <div className="register-modal-header">
                    <h2 id="schedule-form-title">{row ? 'Edit scheduled drawing' : 'Schedule a drawing'}</h2>
                    <button type="button" className="register-icon-button" aria-label="Close" disabled={busy} onClick={onClose}><X size={17} /></button>
                </div>
                <div className="register-modal-grid">
                    <label className="schedule-full-field"><span>WORK TYPE</span>
                        <select value={isRevision ? 'revision' : 'new'} onChange={event => setIsRevision(event.target.value === 'revision')}>
                            <option value="new">New design</option>
                            <option value="revision">Revision change</option>
                        </select>
                    </label>
                    <label><span>CLIENT</span>
                        <select autoFocus required value={builderId} onChange={event => { setBuilderId(event.target.value); setProjectId(''); setSourceId(''); }}>
                            <option value="">{row && !originalBuilder ? row.client : 'Select client'}</option>
                            {builders.map(builder => <option key={builder.id} value={builder.id}>{builder.name}</option>)}
                        </select>
                    </label>
                    <label><span>JOB SITE</span>
                        <select required value={projectId} onChange={event => { setProjectId(event.target.value); setSourceId(''); }}>
                            <option value="">Select job site</option>
                            {preserveSite && <option value={row.project_id}>{row.job_site}</option>}
                            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                        </select>
                    </label>
                    {isRevision && <label className="schedule-full-field"><span>EXISTING DRAWING</span>
                        <select required value={sourceId} disabled={!projectId} onChange={event => {
                            const entry = sources.find(item => item.id === event.target.value);
                            setSourceId(event.target.value);
                            if (entry) setDesign(entry.design.slice(0, 500));
                        }}>
                            <option value="">{!projectId ? 'Select a job site first' : sources.length ? 'Select a Drawing Register entry' : 'No registered drawings for this job site'}</option>
                            {retainedSource && <option value={sourceId}>Previously linked drawing</option>}
                            {sources.map(entry => <option key={entry.id} value={entry.id}>
                                {[entry.drawingNo, entry.design, entry.revisionNo && `Rev ${entry.revisionNo}`].filter(Boolean).join(' · ')}
                            </option>)}
                        </select>
                    </label>}
                    <label className="schedule-full-field"><span>DESIGN REQUIRED</span><input name="design" required maxLength={500} value={design} onChange={event => setDesign(event.target.value)} /></label>
                    <label><span>DATE REQUIRED</span><input name="dateRequired" type="date" required defaultValue={row?.date_required} /></label>
                    <label><span>DRAWING STATUS</span>
                        <select name="status" defaultValue={row?.status ?? 'Planned'}>
                            {statuses.map(status => <option key={status}>{status}</option>)}
                        </select>
                    </label>
                    <label><span>{isRevision ? 'TARGET REVISION' : 'REVISION'}</span><input name="revision" required maxLength={32} defaultValue={row?.revision ?? ''} /></label>
                </div>
                {error && <p className="register-field-error" role="alert">{error}</p>}
                <div className="register-modal-actions">
                    <button type="button" className="register-secondary-button" disabled={busy} onClick={onClose}>Cancel</button>
                    <button className="register-primary-button" disabled={busy || (isRevision && !source && !retainedSource)}>{busy ? 'Saving…' : 'Save drawing'}</button>
                </div>
            </form>
        </div>
    );
}

export default function DrawingSchedulePage({ canEdit }) {
    const [rows, setRows] = useState([]);
    const [builders, setBuilders] = useState([]);
    const [registerEntries, setRegisterEntries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadingSites, setLoadingSites] = useState(canEdit);
    const [error, setError] = useState('');
    const [siteError, setSiteError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [tab, setTab] = useState('Upcoming');
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('');
    const [ascending, setAscending] = useState(true);
    const [rowMenu, setRowMenu] = useState(null);
    const menuRef = useRef(null);
    const [pageSize, setPageSize] = useState(10);
    const [page, setPage] = useState(1);
    const [draft, setDraft] = useState(null);
    const [busy, setBusy] = useState(false);
    const [saveError, setSaveError] = useState('');

    useEffect(() => {
        if (!rowMenu) return;
        menuRef.current?.querySelector('button:not(:disabled)')?.focus();
        function dismiss(event) {
            if (event.type === 'keydown') {
                if (event.key !== 'Escape') return;
                rowMenu.trigger?.focus();
            }
            if (event.type === 'pointerdown' && menuRef.current?.contains(event.target)) return;
            setRowMenu(null);
        }
        window.addEventListener('pointerdown', dismiss);
        window.addEventListener('keydown', dismiss);
        window.addEventListener('scroll', dismiss, true);
        window.addEventListener('resize', dismiss);
        return () => {
            window.removeEventListener('pointerdown', dismiss);
            window.removeEventListener('keydown', dismiss);
            window.removeEventListener('scroll', dismiss, true);
            window.removeEventListener('resize', dismiss);
        };
    }, [rowMenu]);

    useEffect(() => {
        let active = true;
        drawingScheduleAPI.list()
            .then(entries => { if (active) setRows(entries); })
            .catch(failure => { if (active) setError(failure.response?.data?.error ?? 'Could not load the Drawing Schedule.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [attempt]);

    useEffect(() => {
        if (!canEdit) return;
        let active = true;
        Promise.all([safetyProjectsAPI.getBuilders({ includeArchived: false }), safetyProjectsAPI.getDrawingRegisterEntries()])
            .then(([sites, drawings]) => {
                if (!active) return;
                setBuilders(sites);
                setRegisterEntries(drawings);
            })
            .catch(() => { if (active) setSiteError('Could not load clients, job sites and existing drawings.'); })
            .finally(() => { if (active) setLoadingSites(false); });
        return () => { active = false; };
    }, [attempt, canEdit]);

    const search = query.trim().toLowerCase();
    const matching = rows.filter(row => (
        (tab === 'All drawings' || (tab === 'Completed') === (row.status === 'Completed')) &&
        (!filter || row.status === filter) &&
        [row.client, row.job_site, row.design, row.date_required, row.status, row.revision, row.revision_source_id ? 'Revision change' : '']
            .some(value => value.toLowerCase().includes(search))
    )).sort((left, right) => (ascending ? 1 : -1) * left.date_required.localeCompare(right.date_required));
    const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
    const currentPage = Math.min(page, pageCount);
    const start = (currentPage - 1) * pageSize;
    const visible = matching.slice(start, start + pageSize);
    function changeView(update) {
        update();
        setPage(1);
    }

    function retry() {
        setError('');
        setSiteError('');
        setLoading(true);
        setLoadingSites(canEdit);
        setAttempt(value => value + 1);
    }

    function openForm(row = null) {
        setSaveError('');
        setDraft({ row, id: row?.id ?? crypto.randomUUID() });
    }

    function openRowMenu(row, x, y, trigger) {
        setRowMenu({
            row, trigger,
            x: Math.max(4, Math.min(x, window.innerWidth - 145)),
            y: Math.max(4, Math.min(y, window.innerHeight - 75)),
        });
    }

    async function deleteRow(row) {
        setRowMenu(null);
        if (!window.confirm(`Delete “${row.design}” from Drawing Schedule?`)) return;
        await save(async () => {
            await drawingScheduleAPI.remove(row.id);
            setRows(previous => previous.filter(entry => entry.id !== row.id));
        });
    }

    async function save(operation, closeForm = false) {
        setBusy(true);
        setSaveError('');
        try {
            const updated = await operation();
            if (updated) setRows(previous => {
                const entries = new Map(previous.map(row => [row.id, row]));
                updated.forEach(row => entries.set(row.id, row));
                return [...entries.values()];
            });
            setPage(currentPage);
            if (closeForm) setDraft(null);
        } catch (failure) {
            setSaveError(failure.response?.data?.error ?? 'Could not save the drawing schedule change.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="drawing-register-page drawing-schedule-page">
            <div className="schedule-heading">
                <h1>Drawing Schedule</h1>
                {canEdit && <button type="button" className="register-primary-button" onClick={() => openForm()} disabled={loading || loadingSites || !!error || !!siteError || busy}>
                    <Plus size={16} /> Schedule drawing
                </button>}
            </div>
            <div className="schedule-tabs" aria-label="Drawing views">
                {tabs.map(view => <button type="button" key={view} aria-pressed={tab === view} onClick={() => changeView(() => { setTab(view); setFilter(''); })}>{view}</button>)}
            </div>
            <div className="schedule-toolbar">
                <label className="register-search"><Search size={16} /><input type="search" aria-label="Search drawings" placeholder="Search drawings…" value={query} onChange={event => changeView(() => setQuery(event.target.value))} /></label>
                <select aria-label="Filter by drawing status" value={filter} onChange={event => changeView(() => setFilter(event.target.value))}>
                    <option value="">All statuses</option>
                    {statuses.filter(status => tab === 'All drawings' || (tab === 'Completed') === (status === 'Completed')).map(status => <option key={status}>{status}</option>)}
                </select>
            </div>
            {(error || siteError) && <div className="schedule-error" role="alert">{error || siteError} <button onClick={retry}>Retry</button></div>}
            {!draft && saveError && <p className="schedule-error" role="alert">{saveError}</p>}
            <div className="schedule-table-wrap">
                <table className="schedule-table">
                    <thead><tr>
                        <th scope="col">Drawing Status</th><th scope="col">Client</th><th scope="col">Job Site</th><th scope="col">Design Required</th>
                        <th scope="col" aria-sort={ascending ? 'ascending' : 'descending'}><button type="button" onClick={() => changeView(() => setAscending(!ascending))}>Date Required {ascending ? '↑' : '↓'}</button></th>
                        <th scope="col">Revision</th>
                        {canEdit && <th scope="col" className="schedule-actions" aria-label="Row actions" />}
                    </tr></thead>
                    <tbody>
                        {visible.map(row => <tr key={row.id} onContextMenu={canEdit ? event => {
                            event.preventDefault();
                            if (!busy) openRowMenu(row, event.clientX, event.clientY, event.currentTarget.querySelector('.schedule-row-actions'));
                        } : undefined}>
                            <td>{canEdit ? (
                                <select className={`schedule-status status-${statuses.indexOf(row.status)}`} aria-label={`Status for ${row.design}`} value={row.status} disabled={busy} onChange={event => {
                                    const status = event.target.value;
                                    save(() => drawingScheduleAPI.changeStatus([row.id], status));
                                }}>
                                    {statuses.map(status => <option key={status}>{status}</option>)}
                                </select>
                            ) : <span className={`schedule-status status-${statuses.indexOf(row.status)}`}>{row.status}</span>}</td>
                            <td>{row.client}</td><td>{row.job_site}</td>
                            <td>{row.design}</td>
                            <td className="schedule-date">{dateFormat.format(new Date(row.date_required))}</td>
                            <td><div className="schedule-revision">
                                <span>{row.revision}</span>
                                {row.revision_source_id && <span className="schedule-revision-pill">Revision change</span>}
                            </div></td>
                            {canEdit && <td className="schedule-actions">
                                <button className="schedule-row-actions" type="button" aria-expanded={rowMenu?.row.id === row.id}
                                    aria-label={`Actions for ${row.design}`} disabled={busy} onClick={event => {
                                        const bounds = event.currentTarget.getBoundingClientRect();
                                        openRowMenu(row, bounds.right - 140, bounds.bottom, event.currentTarget);
                                    }}><Ellipsis size={17} /></button>
                            </td>}
                        </tr>)}
                        {!visible.length && <tr><td className="schedule-empty" colSpan={canEdit ? 7 : 6}>{loading ? 'Loading drawings…' : error ? 'Schedule unavailable' : 'No drawings in this view.'}</td></tr>}
                    </tbody>
                </table>
            </div>
            <div className="schedule-pagination">
                <span>{matching.length ? `${start + 1}–${start + visible.length} of ${matching.length} drawings` : '0 drawings'}</span>
                <label><select aria-label="Drawings per page" value={pageSize} onChange={event => changeView(() => setPageSize(Number(event.target.value)))}>
                    {[10, 25, 50].map(size => <option key={size} value={size}>{size} per page</option>)}
                </select></label>
                <button type="button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
                <span aria-label="Current page">{currentPage} / {pageCount}</span>
                <button type="button" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
            </div>
            {rowMenu && <div ref={menuRef} className="schedule-row-menu" role="group" aria-label="Drawing actions" style={{ left: rowMenu.x, top: rowMenu.y }}>
                <button type="button" disabled={loadingSites || !!siteError} onClick={() => { openForm(rowMenu.row); setRowMenu(null); }}><Pencil size={14} /> Edit drawing</button>
                <button type="button" onClick={() => deleteRow(rowMenu.row)}><Trash2 size={14} /> Delete drawing</button>
            </div>}
            {draft && <ScheduleForm row={draft.row} builders={builders} registerEntries={registerEntries} busy={busy} error={saveError} onClose={() => { setDraft(null); setSaveError(''); }}
                onSave={entry => save(() => drawingScheduleAPI.save({ ...entry, id: draft.id }), true)} />}
        </main>
    );
}
