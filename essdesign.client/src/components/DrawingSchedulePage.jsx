import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Search, X } from 'lucide-react';
import { drawingScheduleAPI, safetyProjectsAPI } from '../services/api';
import './DrawingRegisterPage.css';
import './DrawingSchedulePage.css';

const statuses = ['Planned', 'In progress', 'In review', 'Completed'];
const tabs = ['Upcoming', 'Completed', 'All drawings'];
const dateFormat = new Intl.DateTimeFormat('en-AU', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function ScheduleForm({ row, builders, busy, error, onClose, onSave }) {
    const originalBuilder = builders.find(builder => builder.projects.some(project => project.id === row?.project_id));
    const [builderId, setBuilderId] = useState(originalBuilder?.id ?? '');
    const [projectId, setProjectId] = useState(row?.project_id ?? '');
    const projects = builders.find(builder => builder.id === builderId)?.projects ?? [];
    const preserveSite = row && !projects.some(project => project.id === row.project_id);

    function submit(event) {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        onSave({
            projectId, design: fields.get('design').trim(), dateRequired: fields.get('dateRequired'),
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
                    <label><span>CLIENT</span>
                        <select autoFocus required value={builderId} onChange={event => { setBuilderId(event.target.value); setProjectId(''); }}>
                            <option value="">{row && !originalBuilder ? row.client : 'Select client'}</option>
                            {builders.map(builder => <option key={builder.id} value={builder.id}>{builder.name}</option>)}
                        </select>
                    </label>
                    <label><span>JOB SITE</span>
                        <select required value={projectId} onChange={event => setProjectId(event.target.value)}>
                            <option value="">Select job site</option>
                            {preserveSite && <option value={row.project_id}>{row.job_site}</option>}
                            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                        </select>
                    </label>
                    <label><span>DESIGN REQUIRED</span><input name="design" required maxLength={500} defaultValue={row?.design} /></label>
                    <label><span>DATE REQUIRED</span><input name="dateRequired" type="date" required defaultValue={row?.date_required} /></label>
                    <label><span>DRAWING STATUS</span>
                        <select name="status" defaultValue={row?.status ?? 'Planned'}>
                            {statuses.map(status => <option key={status}>{status}</option>)}
                        </select>
                    </label>
                    <label><span>REVISION</span><input name="revision" required maxLength={32} defaultValue={row?.revision ?? ''} /></label>
                </div>
                {error && <p className="register-field-error" role="alert">{error}</p>}
                <div className="register-modal-actions">
                    <button type="button" className="register-secondary-button" disabled={busy} onClick={onClose}>Cancel</button>
                    <button className="register-primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save drawing'}</button>
                </div>
            </form>
        </div>
    );
}

export default function DrawingSchedulePage({ canEdit }) {
    const [rows, setRows] = useState([]);
    const [builders, setBuilders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadingSites, setLoadingSites] = useState(canEdit);
    const [error, setError] = useState('');
    const [siteError, setSiteError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [tab, setTab] = useState('Upcoming');
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('');
    const [ascending, setAscending] = useState(true);
    const [selected, setSelected] = useState([]);
    const [pageSize, setPageSize] = useState(10);
    const [page, setPage] = useState(1);
    const [draft, setDraft] = useState(null);
    const [busy, setBusy] = useState(false);
    const [saveError, setSaveError] = useState('');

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
        safetyProjectsAPI.getBuilders({ includeArchived: false })
            .then(entries => { if (active) setBuilders(entries); })
            .catch(() => { if (active) setSiteError('Could not load clients and job sites.'); })
            .finally(() => { if (active) setLoadingSites(false); });
        return () => { active = false; };
    }, [attempt, canEdit]);

    const search = query.trim().toLowerCase();
    const matching = rows.filter(row => (
        (tab === 'All drawings' || (tab === 'Completed') === (row.status === 'Completed')) &&
        (!filter || row.status === filter) &&
        [row.client, row.job_site, row.design, row.date_required, row.status, row.revision]
            .some(value => value.toLowerCase().includes(search))
    )).sort((left, right) => (ascending ? 1 : -1) * left.date_required.localeCompare(right.date_required));
    const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
    const currentPage = Math.min(page, pageCount);
    const start = (currentPage - 1) * pageSize;
    const visible = matching.slice(start, start + pageSize);
    const allSelected = visible.length > 0 && visible.every(row => selected.includes(row.id));

    function changeView(update) {
        update();
        setSelected([]);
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

    async function save(operation, closeForm = false) {
        setBusy(true);
        setSaveError('');
        try {
            const updated = await operation();
            setRows(previous => {
                const entries = new Map(previous.map(row => [row.id, row]));
                updated.forEach(row => entries.set(row.id, row));
                return [...entries.values()];
            });
            setSelected([]);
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
            {selected.length > 0 && <div className="schedule-selection">
                <span>{selected.length} selected</span>
                <select aria-label="Change selected drawing status" value="" disabled={busy} onChange={event => {
                    const status = event.target.value;
                    if (status) save(() => drawingScheduleAPI.changeStatus(selected, status));
                }}>
                    <option value="">Change status</option>
                    {statuses.map(status => <option key={status}>{status}</option>)}
                </select>
            </div>}
            <div className="schedule-table-wrap">
                <table className="schedule-table">
                    <thead><tr>
                        {canEdit && <th className="schedule-check"><input type="checkbox" aria-label="Select all drawings on this page" checked={allSelected} disabled={!visible.length || busy} onChange={() => setSelected(allSelected ? [] : visible.map(row => row.id))} /></th>}
                        <th scope="col">Drawing Status</th><th scope="col">Client</th><th scope="col">Job Site</th><th scope="col">Design Required</th>
                        <th scope="col" aria-sort={ascending ? 'ascending' : 'descending'}><button type="button" onClick={() => changeView(() => setAscending(!ascending))}>Date Required {ascending ? '↑' : '↓'}</button></th>
                        <th scope="col">Revision</th>
                    </tr></thead>
                    <tbody>
                        {visible.map(row => <tr key={row.id} className={selected.includes(row.id) ? 'selected' : ''}>
                            {canEdit && <td className="schedule-check"><input type="checkbox" aria-label={`Select ${row.design} at ${row.job_site}`} checked={selected.includes(row.id)} disabled={busy} onChange={() => setSelected(previous => previous.includes(row.id) ? previous.filter(id => id !== row.id) : [...previous, row.id])} /></td>}
                            <td><span className={`schedule-status status-${statuses.indexOf(row.status)}`}>{row.status}</span></td>
                            <td>{row.client}</td><td>{row.job_site}</td>
                            <td>{canEdit ? <button className="schedule-edit" onClick={() => openForm(row)} disabled={busy || loadingSites || !!siteError}>{row.design}</button> : row.design}</td>
                            <td className="schedule-date">{dateFormat.format(new Date(row.date_required))}</td><td>{row.revision}</td>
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
                <button type="button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => { setSelected([]); setPage(currentPage - 1); }}><ChevronLeft size={16} /></button>
                <span aria-label="Current page">{currentPage} / {pageCount}</span>
                <button type="button" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => { setSelected([]); setPage(currentPage + 1); }}><ChevronRight size={16} /></button>
            </div>
            {draft && <ScheduleForm row={draft.row} builders={builders} busy={busy} error={saveError} onClose={() => { setDraft(null); setSaveError(''); }}
                onSave={entry => save(() => drawingScheduleAPI.save({ ...entry, id: draft.id }), true)} />}
        </main>
    );
}
