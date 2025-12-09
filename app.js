// Data Storage
let appData = {
    event: {
        name: '',
        location: '',
        date: '',
        divisions: [] // Custom divisions for the event
    },
    competitors: [],
    heats: [],
    scores: [],
    races: [],
    multiEvents: [],
    brackets: [],
    beachFlags: []
};

// Store manual orders for each race
let manualRaceOrders = {};

// Google Sheets configuration
let googleSheetsConfig = {
    method: 'webapp', // 'webapp' or 'oauth'
    webAppUrl: '',
    spreadsheetId: '',
    clientId: '' // OAuth 2.0 Client ID
};

// OAuth state
let oauthToken = null;
let tokenClient = null;
let gapiInited = false;
let gisInited = false;

function moveRaceCompetitor(raceId, competitorId, direction) {
    const race = appData.races.find(r => r.id === raceId);
    if (!race) return;
    
    // Initialize manual order if needed
    if (!manualRaceOrders[raceId] || manualRaceOrders[raceId].length === 0) {
        manualRaceOrders[raceId] = race.results.map(r => r.competitorId);
    }
    
    const currentIndex = manualRaceOrders[raceId].findIndex(id => id === competitorId);
    
    if (direction === 'up' && currentIndex > 0) {
        // Swap with the one above
        [manualRaceOrders[raceId][currentIndex], manualRaceOrders[raceId][currentIndex - 1]] = 
        [manualRaceOrders[raceId][currentIndex - 1], manualRaceOrders[raceId][currentIndex]];
    } else if (direction === 'down' && currentIndex < manualRaceOrders[raceId].length - 1) {
        // Swap with the one below
        [manualRaceOrders[raceId][currentIndex], manualRaceOrders[raceId][currentIndex + 1]] = 
        [manualRaceOrders[raceId][currentIndex + 1], manualRaceOrders[raceId][currentIndex]];
    }
    
    // Reorder the actual results array to match manual order
    const newResults = [];
    manualRaceOrders[raceId].forEach((compId, index) => {
        const result = race.results.find(r => r.competitorId === compId);
        if (result) {
            result.place = index + 1;
            newResults.push(result);
        }
    });
    race.results = newResults;
    
    saveToLocalStorage();
    renderRaces();
    updateResults();
}

// Move competitor within their division only
function moveRaceCompetitorInDivision(raceId, competitorId, direction) {
    const race = appData.races.find(r => r.id === raceId);
    if (!race) return;
    
    const competitor = appData.competitors.find(c => c.id === competitorId);
    if (!competitor) return;
    
    const division = competitor.division;
    
    // Get all results in the same division
    const divisionResults = race.results
        .map((r, idx) => ({ ...r, originalIndex: idx }))
        .filter(r => {
            const comp = appData.competitors.find(c => c.id === r.competitorId);
            return comp && comp.division === division;
        });
    
    const currentDivIndex = divisionResults.findIndex(r => r.competitorId === competitorId);
    
    if (direction === 'up' && currentDivIndex > 0) {
        // Swap with the one above in the same division
        const current = divisionResults[currentDivIndex];
        const above = divisionResults[currentDivIndex - 1];
        
        [race.results[current.originalIndex], race.results[above.originalIndex]] = 
        [race.results[above.originalIndex], race.results[current.originalIndex]];
    } else if (direction === 'down' && currentDivIndex < divisionResults.length - 1) {
        // Swap with the one below in the same division
        const current = divisionResults[currentDivIndex];
        const below = divisionResults[currentDivIndex + 1];
        
        [race.results[current.originalIndex], race.results[below.originalIndex]] = 
        [race.results[below.originalIndex], race.results[current.originalIndex]];
    }
    
    // Update manual order
    manualRaceOrders[raceId] = race.results.map(r => r.competitorId);
    
    renderRaces();
    updateResults();
    saveToLocalStorage();
}

window.moveRaceCompetitorInDivision = moveRaceCompetitorInDivision;

// Jersey colors
const jerseyColors = ['red', 'blue', 'yellow', 'white', 'black', 'green'];

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    loadFromLocalStorage();
    loadGSheetsConfig();
    setupEventListeners();
    updateEventInfo();
    renderDivisions();
    updateCompetitorDivisionDropdown();
    renderCompetitors();
    updateAllViews();
});

// Tab switching
function setupEventListeners() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tabName = btn.dataset.tab;
            switchTab(tabName);
        });
    });

    // Setup Tab
    document.getElementById('eventName').addEventListener('change', updateEventInfo);
    document.getElementById('eventLocation').addEventListener('change', updateEventInfo);
    document.getElementById('eventDate').addEventListener('change', updateEventInfo);
    document.getElementById('addCompetitorBtn').addEventListener('click', addCompetitor);
    document.getElementById('importCompetitorsBtn').addEventListener('click', showImportCompetitorsModal);
    document.getElementById('cancelImportBtn').addEventListener('click', hideImportCompetitorsModal);
    document.getElementById('startImportBtn').addEventListener('click', importCompetitorsFromSheets);
    document.getElementById('removeDuplicatesBtn').addEventListener('click', removeDuplicateCompetitors);
    document.getElementById('clearCompetitorsBtn').addEventListener('click', clearAllCompetitors);
    document.getElementById('addDivisionBtn').addEventListener('click', addDivision);
    document.getElementById('removeDuplicateDivisionsBtn').addEventListener('click', removeDuplicateDivisions);
    document.getElementById('clearDivisionsBtn').addEventListener('click', clearAllDivisions);
    document.getElementById('newDivisionInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') addDivision();
    });

    // Race Tab
    document.getElementById('createRaceBtn').addEventListener('click', showCreateRaceForm);

    // Multi-Event Tab
    document.getElementById('createMultiEventBtn').addEventListener('click', showCreateMultiEventForm);
    document.getElementById('cancelMultiEventBtn').addEventListener('click', hideCreateMultiEventForm);
    document.getElementById('saveMultiEventBtn').addEventListener('click', saveMultiEvent);
    document.getElementById('pointSystem').addEventListener('change', toggleCustomPoints);
    
    // Brackets Tab
    document.getElementById('createBracketBtn').addEventListener('click', showCreateBracketForm);
    document.getElementById('cancelBracketBtn').addEventListener('click', hideCreateBracketForm);
    document.getElementById('saveBracketBtn').addEventListener('click', saveBracket);
    document.getElementById('selectAllBracketCompetitors').addEventListener('click', () => {
        document.querySelectorAll('#bracketCompetitorsList .competitor-select-btn').forEach(btn => btn.classList.add('selected'));
    });
    document.getElementById('deselectAllBracketCompetitors').addEventListener('click', () => {
        document.querySelectorAll('#bracketCompetitorsList .competitor-select-btn').forEach(btn => btn.classList.remove('selected'));
    });
    
    // Beach Flags Tab
    document.getElementById('createBeachFlagsBtn').addEventListener('click', showCreateBeachFlagsForm);
    document.getElementById('cancelBeachFlagsBtn').addEventListener('click', hideCreateBeachFlagsForm);
    document.getElementById('saveBeachFlagsBtn').addEventListener('click', saveBeachFlags);
    document.getElementById('selectAllBeachFlagsCompetitors').addEventListener('click', () => {
        document.querySelectorAll('#beachFlagsCompetitorsList .competitor-select-btn').forEach(btn => btn.classList.add('selected'));
    });
    document.getElementById('deselectAllBeachFlagsCompetitors').addEventListener('click', () => {
        document.querySelectorAll('#beachFlagsCompetitorsList .competitor-select-btn').forEach(btn => btn.classList.remove('selected'));
    });
    
    // Google Sheets
    document.getElementById('gsheetsMethod').addEventListener('change', toggleMethodFields);
    document.getElementById('toggleGSheetsBtn').addEventListener('click', toggleGSheetsConfig);
    document.getElementById('saveGSheetsConfigBtn').addEventListener('click', saveGSheetsConfig);
    document.getElementById('testGSheetsBtn').addEventListener('click', testGSheetsConnection);
    document.getElementById('publishToSheetsBtn').addEventListener('click', publishToGoogleSheets);
    document.getElementById('signInGoogleBtn').addEventListener('click', signInWithGoogle);
    document.getElementById('signOutGoogleBtn').addEventListener('click', signOutFromGoogle);
    
    // Copy Web App Code button
    const copyCodeBtn = document.getElementById('copyWebAppCodeBtn');
    if (copyCodeBtn) {
        copyCodeBtn.addEventListener('click', () => {
            const codeText = document.getElementById('webappCodeSnippet').textContent;
            navigator.clipboard.writeText(codeText).then(() => {
                alert('✅ Code copied to clipboard!');
            }).catch(err => {
                console.error('Copy failed:', err);
                alert('❌ Failed to copy. Please select and copy manually.');
            });
        });
    }

    // Export/Import
    document.getElementById('clearAllBtn').addEventListener('click', clearAllData);
    document.getElementById('exportBtn').addEventListener('click', exportData);
    
    // Save/Load Dropdowns
    document.getElementById('saveBtn').addEventListener('click', toggleSaveMenu);
    document.getElementById('loadBtn').addEventListener('click', toggleLoadMenu);
    document.getElementById('saveEventBtn').addEventListener('click', saveFullEvent);
    document.getElementById('saveTemplateBtn').addEventListener('click', saveTemplate);
    document.getElementById('saveResultsBtn').addEventListener('click', saveResults);
    document.getElementById('exportPDFBtn').addEventListener('click', exportResultsToPDF);
    document.getElementById('exportExcelBtn').addEventListener('click', exportResultsToExcel);
    document.getElementById('loadEventBtn').addEventListener('click', () => document.getElementById('loadEventFile').click());
    document.getElementById('loadTemplateBtn').addEventListener('click', () => document.getElementById('loadTemplateFile').click());
    document.getElementById('loadResultsBtn').addEventListener('click', () => document.getElementById('loadResultsFile').click());
    document.getElementById('loadEventFile').addEventListener('change', loadFullEvent);
    document.getElementById('loadTemplateFile').addEventListener('change', loadTemplate);
    document.getElementById('loadResultsFile').addEventListener('change', loadResults);
    
    // Close dropdowns when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.dropdown-wrapper')) {
            document.querySelectorAll('.dropdown-menu').forEach(menu => menu.classList.remove('show'));
        }
    });

    // Auto-save
    setInterval(saveToLocalStorage, 5000);
}

function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    document.getElementById(tabName).classList.add('active');

    if (tabName === 'races') {
        renderRaces();
    } else if (tabName === 'brackets') {
        renderBrackets();
    } else if (tabName === 'beachflags') {
        renderBeachFlags();
    } else if (tabName === 'multievents') {
        renderMultiEvents();
    } else if (tabName === 'results') {
        updateResults();
    }
}

// Event Info
function updateEventInfo() {
    appData.event.name = document.getElementById('eventName').value;
    appData.event.location = document.getElementById('eventLocation').value;
    appData.event.date = document.getElementById('eventDate').value;
    // divisions are managed separately
    saveToLocalStorage();
}

// Division Management
function addDivision() {
    const input = document.getElementById('newDivisionInput');
    const divisionName = input.value.trim();
    
    console.log('addDivision called with:', divisionName);
    
    if (!divisionName) {
        alert('Please enter a division name');
        return;
    }
    
    if (appData.event.divisions.includes(divisionName)) {
        alert('This division already exists');
        return;
    }
    
    appData.event.divisions.push(divisionName);
    input.value = '';
    
    console.log('Division added, current divisions:', appData.event.divisions);
    
    renderDivisions();
    updateCompetitorDivisionDropdown();
    updateRaceDivisionFilters();
    saveToLocalStorage();
}

function removeDivision(divisionName) {
    if (!confirm(`Remove division "${divisionName}"? Competitors in this division will keep their assignment.`)) {
        return;
    }
    
    appData.event.divisions = appData.event.divisions.filter(d => d !== divisionName);
    
    renderDivisions();
    updateCompetitorDivisionDropdown();
    updateRaceDivisionFilters();
    saveToLocalStorage();
}

function clearAllDivisions() {
    if (appData.event.divisions.length === 0) {
        alert('No divisions to clear.');
        return;
    }
    
    if (!confirm(`Are you sure you want to delete all ${appData.event.divisions.length} divisions?\n\nCompetitors will keep their current division assignments.\n\nThis cannot be undone.`)) {
        return;
    }
    
    appData.event.divisions = [];
    
    renderDivisions();
    updateCompetitorDivisionDropdown();
    updateRaceDivisionFilters();
    saveToLocalStorage();
    
    alert('✅ All divisions have been cleared.');
}

function removeDuplicateDivisions() {
    const originalCount = appData.event.divisions.length;
    
    if (originalCount === 0) {
        alert('No divisions to check for duplicates.');
        return;
    }
    
    if (!confirm(`This will remove duplicate divisions (case-insensitive).\n\nCurrent count: ${originalCount}\n\nContinue?`)) {
        return;
    }
    
    // Remove duplicates (case-insensitive)
    const seen = new Set();
    const unique = [];
    
    appData.event.divisions.forEach(division => {
        const lowerCase = division.toLowerCase();
        if (!seen.has(lowerCase)) {
            seen.add(lowerCase);
            unique.push(division);
        }
    });
    
    const removedCount = originalCount - unique.length;
    appData.event.divisions = unique;
    
    renderDivisions();
    updateCompetitorDivisionDropdown();
    updateRaceDivisionFilters();
    saveToLocalStorage();
    
    alert(`✅ Removed ${removedCount} duplicate divisions.\n\nBefore: ${originalCount}\nAfter: ${unique.length}`);
}

// Make removeDivision available globally for onclick handlers
window.removeDivision = removeDivision;

function renderDivisions() {
    const container = document.getElementById('divisionsList');
    
    console.log('renderDivisions called, divisions:', appData.event.divisions);
    
    if (!container) {
        console.error('divisionsList container not found!');
        return;
    }
    
    if (appData.event.divisions.length === 0) {
        container.innerHTML = '<p style="color: #6c757d; font-style: italic;">No divisions added yet. Add divisions to organize competitors.</p>';
        return;
    }
    
    container.innerHTML = appData.event.divisions.map(division => `
        <div class="division-tag">
            <span class="division-name">${division}</span>
            <button class="btn-remove-division" onclick="removeDivision('${division.replace(/'/g, "\\'")}')">×</button>
        </div>
    `).join('');
}

function updateCompetitorDivisionDropdown() {
    const select = document.getElementById('competitorDivision');
    
    select.innerHTML = '<option value="">Select Division</option>' +
        appData.event.divisions.map(division => 
            `<option value="${division}">${division}</option>`
        ).join('');
}

function updateRaceDivisionFilters() {
    // Update division filters in existing races
    renderRaces();
}

// Competitors
function showImportCompetitorsModal() {
    document.getElementById('importCompetitorsModal').style.display = 'block';
}

function hideImportCompetitorsModal() {
    document.getElementById('importCompetitorsModal').style.display = 'none';
}

function removeDuplicateCompetitors() {
    const originalCount = appData.competitors.length;
    
    if (originalCount === 0) {
        alert('No competitors to check for duplicates.');
        return;
    }
    
    if (!confirm(`This will remove duplicate competitors (same name or bib number).\n\nCurrent count: ${originalCount}\n\nContinue?`)) {
        return;
    }
    
    // Track unique competitors by bib and by name
    const seen = new Map();
    const unique = [];
    
    appData.competitors.forEach(competitor => {
        const nameKey = `${competitor.firstName.toLowerCase()}_${competitor.lastName.toLowerCase()}`;
        const bibKey = `bib_${competitor.bib}`;
        
        // Check if we've seen this name or bib before
        if (!seen.has(nameKey) && !seen.has(bibKey)) {
            seen.set(nameKey, true);
            seen.set(bibKey, true);
            unique.push(competitor);
        }
    });
    
    const removedCount = originalCount - unique.length;
    appData.competitors = unique;
    
    renderCompetitors();
    saveToLocalStorage();
    
    alert(`✅ Removed ${removedCount} duplicate competitors.\n\nBefore: ${originalCount}\nAfter: ${unique.length}`);
}

function clearAllCompetitors() {
    if (appData.competitors.length === 0) {
        alert('No competitors to clear.');
        return;
    }
    
    if (!confirm(`Are you sure you want to delete all ${appData.competitors.length} competitors?\n\nThis cannot be undone.`)) {
        return;
    }
    
    appData.competitors = [];
    renderCompetitors();
    saveToLocalStorage();
    
    alert('✅ All competitors have been cleared.');
}

async function importCompetitorsFromSheets() {
    const csvData = document.getElementById('importCsvData').value.trim();
    
    if (!csvData) {
        alert('Please paste CSV data from your Google Sheet');
        return;
    }
    
    const btn = document.getElementById('startImportBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Importing...';
    
    try {
        console.log('Importing from CSV data');
        
        // Parse CSV
        const lines = csvData.split('\n').filter(line => line.trim());
        if (lines.length < 2) {
            throw new Error('CSV appears to be empty or has only headers.');
        }
        
        // Parse header row
        const headers = parseCSVLine(lines[0]).map(h => h.trim().toLowerCase().replace(/[\s_]/g, ''));
        console.log('Headers:', headers);
        
        // Find column indices
        const firstNameIdx = headers.findIndex(h => h.includes('firstname') || h === 'first');
        const lastNameIdx = headers.findIndex(h => h.includes('lastname') || h === 'last');
        const locationIdx = headers.findIndex(h => h.includes('location') || h.includes('club'));
        const bibIdx = headers.findIndex(h => h.includes('bib'));
        const ageIdx = headers.findIndex(h => h.includes('age'));
        const divisionIdx = headers.findIndex(h => h.includes('division') || h.includes('category'));
        
        if (firstNameIdx === -1 || lastNameIdx === -1) {
            throw new Error('Could not find FirstName and LastName columns. Please check your CSV format.');
        }
        
        let importedCount = 0;
        let skippedCount = 0;
        
        // Process each row
        for (let i = 1; i < lines.length; i++) {
            const cells = parseCSVLine(lines[i]);
            
            const firstName = cells[firstNameIdx]?.trim();
            const lastName = cells[lastNameIdx]?.trim();
            const location = locationIdx >= 0 ? cells[locationIdx]?.trim() : '';
            const bib = bibIdx >= 0 ? cells[bibIdx]?.trim() : String(i);
            const age = ageIdx >= 0 ? cells[ageIdx]?.trim() : '';
            const division = divisionIdx >= 0 ? cells[divisionIdx]?.trim() : '';
            
            if (!firstName || !lastName) {
                console.log(`Skipping row ${i + 1}: missing name`);
                skippedCount++;
                continue;
            }
            
            // Check if competitor already exists (by bib number OR name)
            const existingByBib = appData.competitors.find(c => c.bib === bib);
            const existingByName = appData.competitors.find(c => 
                c.firstName.toLowerCase() === firstName.toLowerCase() && 
                c.lastName.toLowerCase() === lastName.toLowerCase()
            );
            
            if (existingByBib || existingByName) {
                console.log(`Skipping duplicate: ${firstName} ${lastName} (bib #${bib})`);
                skippedCount++;
                continue;
            }
            
            // Add division if it doesn't exist
            if (division && !appData.event.divisions.includes(division)) {
                appData.event.divisions.push(division);
            }
            
            // Create competitor
            const competitor = {
                id: Date.now().toString() + '-' + i,
                firstName,
                lastName,
                location: location || 'N/A',
                bib,
                age: age || 'N/A',
                division: division || (appData.event.divisions[0] || 'Open')
            };
            
            appData.competitors.push(competitor);
            importedCount++;
        }
        
        console.log(`Import complete: ${importedCount} added, ${skippedCount} skipped`);
        
        // Update UI
        renderDivisions();
        updateCompetitorDivisionDropdown();
        renderCompetitors();
        saveToLocalStorage();
        
        hideImportCompetitorsModal();
        alert(`✅ Successfully imported ${importedCount} competitors!${skippedCount > 0 ? `\n${skippedCount} entries were skipped (duplicates or missing data).` : ''}`);
        
    } catch (error) {
        console.error('Import error:', error);
        alert(`❌ Import failed:\n${error.message}\n\nMake sure:\n1. First row contains headers\n2. Required columns exist (FirstName, LastName)\n3. Data is separated by commas or tabs`);
    } finally {
        btn.disabled = false;
        btn.textContent = '📥 Import Competitors';
    }
}

function parseCSVLine(line) {
    // Check if line contains tabs - if so, use tab as delimiter
    const delimiter = line.includes('\t') ? '\t' : ',';
    
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        
        if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === delimiter && !inQuotes) {
            result.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    
    result.push(current);
    return result;
}

function addCompetitor() {
    const firstName = document.getElementById('competitorFirstName').value.trim();
    const lastName = document.getElementById('competitorLastName').value.trim();
    const location = document.getElementById('competitorLocation').value.trim();
    const bib = document.getElementById('competitorBib').value.trim();
    const age = document.getElementById('competitorAge').value.trim();
    const division = document.getElementById('competitorDivision').value;

    if (!firstName || !lastName) {
        alert('Please enter first and last name');
        return;
    }
    
    if (!location) {
        alert('Please enter location');
        return;
    }
    
    if (!bib) {
        alert('Please enter bib number');
        return;
    }
    
    if (!age) {
        alert('Please enter age');
        return;
    }
    
    if (!division) {
        alert('Please select a division');
        return;
    }

    const competitor = {
        id: Date.now().toString(),
        firstName,
        lastName,
        location,
        bib,
        age,
        division
    };

    appData.competitors.push(competitor);
    
    document.getElementById('competitorFirstName').value = '';
    document.getElementById('competitorLastName').value = '';
    document.getElementById('competitorLocation').value = '';
    document.getElementById('competitorBib').value = '';
    document.getElementById('competitorAge').value = '';
    document.getElementById('competitorDivision').value = '';

    renderCompetitors();
    updateHeatCompetitorsList();
    saveToLocalStorage();
}

function renderCompetitors() {
    const container = document.getElementById('competitorsList');
    
    if (appData.competitors.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #6c757d; padding: 20px;">No competitors added yet</p>';
        return;
    }

    container.innerHTML = appData.competitors.map(comp => `
        <div class="competitor-card">
            <div class="competitor-info">
                <div class="competitor-name">${comp.firstName} ${comp.lastName}</div>
                <div class="competitor-details">
                    <span class="competitor-bib">Bib #${comp.bib}</span>
                    ${comp.division ? `<span class="competitor-division">${comp.division}</span>` : ''}
                    ${comp.location ? `<span class="competitor-location">${comp.location}</span>` : ''}
                    ${comp.age ? `<span class="competitor-age">Age ${comp.age}</span>` : ''}
                </div>
            </div>
            <button class="btn btn-danger btn-small" onclick="deleteCompetitor('${comp.id}')">Delete</button>
        </div>
    `).join('');
}

function deleteCompetitor(id) {
    if (!confirm('Are you sure you want to delete this competitor?')) return;
    
    appData.competitors = appData.competitors.filter(c => c.id !== id);
    renderCompetitors();
    updateHeatCompetitorsList();
    saveToLocalStorage();
}

// Heats Management
function showCreateHeatForm() {
    if (appData.competitors.length < 2) {
        alert('You need at least 2 competitors to create a heat');
        return;
    }

    const nextHeatNumber = appData.heats.length + 1;
    document.getElementById('heatNumber').value = nextHeatNumber;
    document.getElementById('createHeatForm').style.display = 'block';
    updateHeatCompetitorsList();
}

function hideCreateHeatForm() {
    document.getElementById('createHeatForm').style.display = 'none';
}

function updateHeatCompetitorsList() {
    const container = document.getElementById('heatCompetitorsList');
    container.innerHTML = appData.competitors.map(comp => `
        <label class="checkbox-item">
            <input type="checkbox" value="${comp.id}">
            <span>${comp.firstName} ${comp.lastName} (#${comp.bib})</span>
        </label>
    `).join('');
}

function saveHeat() {
    const heatNumber = parseInt(document.getElementById('heatNumber').value);
    const checkboxes = document.querySelectorAll('#heatCompetitorsList input[type="checkbox"]:checked');
    const competitorIds = Array.from(checkboxes).map(cb => cb.value);

    if (competitorIds.length < 2 || competitorIds.length > 6) {
        alert('Please select 2-6 competitors');
        return;
    }

    const heat = {
        id: Date.now().toString(),
        heatNumber,
        status: 'scheduled',
        startTime: null,
        endTime: null,
        duration: appData.event.heatDuration * 60,
        competitors: competitorIds.map((id, index) => ({
            competitorId: id,
            jerseyColor: jerseyColors[index],
            totalScore: 0,
            waves: [],
            rank: null
        }))
    };

    appData.heats.push(heat);
    hideCreateHeatForm();
    renderHeats();
    saveToLocalStorage();
}

function renderHeats() {
    const container = document.getElementById('heatsList');
    
    if (appData.heats.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #6c757d; padding: 20px;">No heats created yet</p>';
        return;
    }

    container.innerHTML = appData.heats.map(heat => {
        const statusClass = heat.status;
        const statusText = heat.status.charAt(0).toUpperCase() + heat.status.slice(1);
        
        return `
            <div class="heat-card ${statusClass}">
                <div class="heat-header">
                    <div class="heat-title">Heat ${heat.heatNumber}</div>
                    <span class="heat-status ${statusClass}">${statusText}</span>
                </div>
                
                ${heat.status === 'live' ? `
                    <div class="heat-timer" id="timer-${heat.id}">
                        ${formatTime(heat.remainingTime || heat.duration)}
                    </div>
                ` : ''}
                
                <div class="heat-competitors">
                    ${heat.competitors.map((hc, index) => {
                        const competitor = appData.competitors.find(c => c.id === hc.competitorId);
                        if (!competitor) return '';
                        
                        const rankClass = hc.rank ? `rank-${hc.rank}` : '';
                        
                        return `
                            <div class="heat-competitor ${rankClass}">
                                <div class="competitor-jersey jersey-${hc.jerseyColor}"></div>
                                <div class="competitor-details">
                                    <div class="competitor-name">${competitor.firstName} ${competitor.lastName}</div>
                                    <div class="competitor-bib">#${competitor.bib}</div>
                                </div>
                                <div class="competitor-score">${hc.totalScore.toFixed(2)}</div>
                                ${hc.rank ? `<div style="font-size: 1.5rem; font-weight: 700; color: #667eea; margin-left: 10px;">#${hc.rank}</div>` : ''}
                            </div>
                        `;
                    }).join('')}
                </div>
                
                <div class="heat-controls">
                    ${heat.status === 'scheduled' ? `
                        <button class="btn btn-success" onclick="startHeat('${heat.id}')">Start Heat</button>
                    ` : ''}
                    ${heat.status === 'live' ? `
                        <button class="btn btn-warning" onclick="pauseHeat('${heat.id}')">Pause</button>
                        <button class="btn btn-danger" onclick="finishHeat('${heat.id}')">Finish</button>
                    ` : ''}
                    ${heat.status === 'paused' ? `
                        <button class="btn btn-success" onclick="resumeHeat('${heat.id}')">Resume</button>
                        <button class="btn btn-danger" onclick="finishHeat('${heat.id}')">Finish</button>
                    ` : ''}
                    ${heat.status === 'completed' ? `
                        <button class="btn btn-secondary" onclick="viewResults('${heat.id}')">View Results</button>
                    ` : ''}
                    <button class="btn btn-danger btn-small" onclick="deleteHeat('${heat.id}')">Delete</button>
                </div>
            </div>
        `;
    }).join('');
}

function startHeat(heatId) {
    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    heat.status = 'live';
    heat.startTime = Date.now();
    heat.remainingTime = heat.duration;
    
    startTimer(heatId);
    renderHeats();
    saveToLocalStorage();
}

function pauseHeat(heatId) {
    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    heat.status = 'paused';
    stopTimer(heatId);
    renderHeats();
    saveToLocalStorage();
}

function resumeHeat(heatId) {
    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    heat.status = 'live';
    startTimer(heatId);
    renderHeats();
    saveToLocalStorage();
}

function finishHeat(heatId) {
    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    heat.status = 'completed';
    heat.endTime = Date.now();
    stopTimer(heatId);
    calculateRankings(heatId);
    renderHeats();
    saveToLocalStorage();
}

function deleteHeat(heatId) {
    if (!confirm('Are you sure you want to delete this heat?')) return;
    
    stopTimer(heatId);
    appData.heats = appData.heats.filter(h => h.id !== heatId);
    appData.scores = appData.scores.filter(s => s.heatId !== heatId);
    renderHeats();
    saveToLocalStorage();
}

// Timer Management
const activeTimers = {};

function startTimer(heatId) {
    stopTimer(heatId);
    
    activeTimers[heatId] = setInterval(() => {
        const heat = appData.heats.find(h => h.id === heatId);
        if (!heat || heat.status !== 'live') {
            stopTimer(heatId);
            return;
        }

        heat.remainingTime = Math.max(0, heat.remainingTime - 1);
        
        const timerEl = document.getElementById(`timer-${heatId}`);
        if (timerEl) {
            timerEl.textContent = formatTime(heat.remainingTime);
        }

        updateLiveView();

        if (heat.remainingTime === 0) {
            finishHeat(heatId);
        }
    }, 1000);
}

function stopTimer(heatId) {
    if (activeTimers[heatId]) {
        clearInterval(activeTimers[heatId]);
        delete activeTimers[heatId];
    }
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Judge Panel
function updateJudgeHeatSelect() {
    const select = document.getElementById('judgeHeatSelect');
    const activeHeats = appData.heats.filter(h => h.status === 'live' || h.status === 'paused');
    
    if (activeHeats.length === 0) {
        select.innerHTML = '<option value="">No active heats</option>';
        document.getElementById('judgePanel').innerHTML = '<p style="text-align: center; color: #6c757d; padding: 40px;">No active heats available for judging</p>';
        return;
    }

    select.innerHTML = activeHeats.map(h => 
        `<option value="${h.id}">Heat ${h.heatNumber}</option>`
    ).join('');
    
    updateJudgePanel();
}

function updateJudgePanel() {
    const heatId = document.getElementById('judgeHeatSelect').value;
    if (!heatId) return;

    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    const judgeName = document.getElementById('judgeName').value || 'Judge';
    const panel = document.getElementById('judgePanel');

    panel.innerHTML = heat.competitors.map(hc => {
        const competitor = appData.competitors.find(c => c.id === hc.competitorId);
        if (!competitor) return '';

        const judgeScores = appData.scores.filter(s => 
            s.heatId === heatId && 
            s.competitorId === hc.competitorId && 
            s.judgeName === judgeName
        );

        return `
            <div class="judge-competitor-card">
                <div class="judge-competitor-header">
                    <div class="competitor-jersey jersey-${hc.jerseyColor}"></div>
                    <div style="flex: 1;">
                        <div style="font-size: 1.5rem; font-weight: 700;">${competitor.firstName} ${competitor.lastName}</div>
                        <div style="color: #6c757d;">Bib #${competitor.bib}</div>
                        <div style="color: #667eea; font-weight: 600; margin-top: 5px;">Total: ${hc.totalScore.toFixed(2)}</div>
                    </div>
                </div>

                <div class="wave-selector">
                    ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(wave => `
                        <button class="wave-btn" onclick="selectWave('${hc.competitorId}', ${wave})">
                            Wave ${wave}
                        </button>
                    `).join('')}
                </div>

                <div class="score-input-group" id="score-input-${hc.competitorId}">
                    <input type="number" 
                           class="score-input" 
                           id="wave-score-${hc.competitorId}"
                           min="0" 
                           max="10" 
                           step="0.1" 
                           placeholder="0.0">
                    <button class="btn btn-primary" 
                            style="padding: 20px 30px; font-size: 1.2rem;"
                            onclick="submitScore('${heatId}', '${hc.competitorId}')">
                        Submit Score
                    </button>
                </div>

                ${judgeScores.length > 0 ? `
                    <div class="wave-history">
                        <h4 style="margin-bottom: 10px;">Your Scores:</h4>
                        ${judgeScores.map(s => `
                            <div class="wave-score-item">
                                <span>Wave ${s.waveNumber}</span>
                                <span style="font-weight: 700; font-family: 'Courier New', monospace;">${s.score.toFixed(1)}</span>
                            </div>
                        `).join('')}
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

let selectedWaves = {};

function selectWave(competitorId, waveNumber) {
    selectedWaves[competitorId] = waveNumber;
    
    document.querySelectorAll(`#score-input-${competitorId} .wave-btn`).forEach(btn => {
        btn.classList.remove('active');
    });
    
    event.target.classList.add('active');
}

function submitScore(heatId, competitorId) {
    const judgeName = document.getElementById('judgeName').value.trim();
    if (!judgeName) {
        alert('Please enter your judge name');
        return;
    }

    const waveNumber = selectedWaves[competitorId];
    if (!waveNumber) {
        alert('Please select a wave number');
        return;
    }

    const scoreInput = document.getElementById(`wave-score-${competitorId}`);
    const score = parseFloat(scoreInput.value);

    if (isNaN(score) || score < 0 || score > 10) {
        alert('Please enter a valid score between 0 and 10');
        return;
    }

    // Check for duplicate
    const existingScore = appData.scores.find(s => 
        s.heatId === heatId && 
        s.competitorId === competitorId && 
        s.judgeName === judgeName && 
        s.waveNumber === waveNumber
    );

    if (existingScore) {
        if (!confirm(`You already scored Wave ${waveNumber}. Update score?`)) return;
        existingScore.score = score;
    } else {
        appData.scores.push({
            id: Date.now().toString(),
            heatId,
            competitorId,
            judgeName,
            waveNumber,
            score,
            timestamp: Date.now()
        });
    }

    // Recalculate total scores
    calculateTotalScores(heatId);
    
    scoreInput.value = '';
    selectedWaves[competitorId] = null;
    updateJudgePanel();
    renderHeats();
    updateLiveView();
    saveToLocalStorage();
}

function calculateTotalScores(heatId) {
    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    heat.competitors.forEach(hc => {
        const competitorScores = appData.scores.filter(s => 
            s.heatId === heatId && s.competitorId === hc.competitorId
        );

        if (competitorScores.length === 0) {
            hc.totalScore = 0;
            return;
        }

        // Group by wave and average across judges
        const waveAverages = {};
        competitorScores.forEach(s => {
            if (!waveAverages[s.waveNumber]) {
                waveAverages[s.waveNumber] = [];
            }
            waveAverages[s.waveNumber].push(s.score);
        });

        const avgScores = Object.keys(waveAverages).map(wave => {
            const scores = waveAverages[wave];
            const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
            return { wave: parseInt(wave), avg };
        });

        // Sort by score and take top N based on format
        avgScores.sort((a, b) => b.avg - a.avg);
        
        let topN = 2; // default
        if (appData.event.scoringFormat === '5-wave') topN = 5;
        else if (appData.event.scoringFormat === 'best-wave') topN = 1;

        const topWaves = avgScores.slice(0, topN);
        hc.totalScore = topWaves.reduce((sum, w) => sum + w.avg, 0);
        hc.waves = avgScores;
    });
}

function calculateRankings(heatId) {
    const heat = appData.heats.find(h => h.id === heatId);
    if (!heat) return;

    const sorted = [...heat.competitors].sort((a, b) => b.totalScore - a.totalScore);
    
    sorted.forEach((competitor, index) => {
        const original = heat.competitors.find(c => c.competitorId === competitor.competitorId);
        if (original) {
            original.rank = index + 1;
        }
    });
}

// Live View
function updateLiveView() {
    const liveHeat = appData.heats.find(h => h.status === 'live');
    
    const eventInfo = document.getElementById('liveEventInfo');
    const timer = document.getElementById('liveTimer');
    const status = document.getElementById('liveStatus');
    const leaderboard = document.getElementById('liveLeaderboard');

    if (!liveHeat) {
        eventInfo.textContent = appData.event.name || 'No Event Name';
        timer.textContent = '--:--';
        status.textContent = 'No Heat Active';
        leaderboard.innerHTML = '<p style="text-align: center; color: #6c757d; padding: 40px;">No heat currently in progress</p>';
        return;
    }

    eventInfo.textContent = `${appData.event.name || 'Event'} - Heat ${liveHeat.heatNumber}`;
    timer.textContent = formatTime(liveHeat.remainingTime || liveHeat.duration);
    status.innerHTML = '🔴 LIVE';

    const sorted = [...liveHeat.competitors].sort((a, b) => b.totalScore - a.totalScore);

    leaderboard.innerHTML = sorted.map((hc, index) => {
        const competitor = appData.competitors.find(c => c.id === hc.competitorId);
        if (!competitor) return '';

        return `
            <div class="live-competitor">
                <div class="live-rank">${index + 1}</div>
                <div class="competitor-jersey jersey-${hc.jerseyColor}"></div>
                <div class="live-competitor-info">
                    <div class="live-competitor-name">${competitor.firstName} ${competitor.lastName}</div>
                    <div class="live-competitor-bib">Bib #${competitor.bib}</div>
                </div>
                <div class="live-score">${hc.totalScore.toFixed(2)}</div>
            </div>
        `;
    }).join('');
}

// Results
function updateResults() {
    const filterSelect = document.getElementById('resultsHeatFilter');
    const resultsList = document.getElementById('resultsList');

    // Update filter dropdown
    filterSelect.innerHTML = '<option value="all">All Events</option>' +
        '<optgroup label="Beach Flags">' +
        appData.beachFlags.filter(bf => bf.results).map(bf => `<option value="beachflags-${bf.id}">${bf.name}</option>`).join('') +
        '</optgroup>' +
        '<optgroup label="Brackets">' +
        appData.brackets.map(b => `<option value="bracket-${b.id}">${b.name}</option>`).join('') +
        '</optgroup>' +
        '<optgroup label="Races">' +
        appData.races.map(r => `<option value="race-${r.id}">${r.name}</option>`).join('') +
        '</optgroup>' +
        '<optgroup label="Multi-Events">' +
        appData.multiEvents.map(me => `<option value="multi-${me.id}">${me.name}</option>`).join('') +
        '</optgroup>';

    const selectedValue = filterSelect.value;
    
    let html = '';

    // Show multi-events if selected or all
    if (selectedValue === 'all' || selectedValue.startsWith('multi-')) {
        const multiEventsToShow = selectedValue === 'all' 
            ? appData.multiEvents 
            : appData.multiEvents.filter(me => selectedValue === `multi-${me.id}`);

        multiEventsToShow.forEach(multiEvent => {
            const standingsByDivision = calculateMultiEventStandingsByDivision(multiEvent);
            if (Object.keys(standingsByDivision).length === 0) return;

            html += `
                <div class="result-heat">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="margin: 0; flex: 1;">${multiEvent.name} - Multi-Event Leaderboard</h3>
                        <button onclick="deleteMultiEvent(${multiEvent.id})" style="padding: 5px 10px; background: #dc3545; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Delete</button>
                    </div>
                    <div style="margin-bottom: 10px; color: #6c757d; font-size: 0.9rem;">
                        Includes: ${multiEvent.raceIds.map(raceId => {
                            const race = appData.races.find(r => r.id === raceId);
                            return race ? race.name : '';
                        }).filter(Boolean).join(', ')}
                    </div>
                    ${Object.keys(standingsByDivision).sort().map((divisionName, divIdx) => {
                        const standings = standingsByDivision[divisionName];
                        const sectionId = `multi-${multiEvent.id}-div-${divIdx}`;
                        return `
                            <h4 style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 8px 12px; border-radius: 6px; margin-top: 15px; margin-bottom: 10px; cursor: pointer; user-select: none;" onclick="toggleResultsSection('${sectionId}')">
                                <span id="${sectionId}-icon">▼</span> ${divisionName} Division
                            </h4>
                            <div id="${sectionId}" class="result-table-wrapper">
                                <table class="result-table">
                                    <thead>
                                        <tr>
                                            <th>Rank</th>
                                            <th>Competitor</th>
                                            <th>Bib</th>
                                            <th>Total Points</th>
                                            <th>Breakdown</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${standings.map((entry, index) => {
                                            return `
                                                <tr>
                                                    <td style="font-weight: 700; font-size: 1.2rem;">${index + 1}</td>
                                                    <td>${entry.competitor.firstName} ${entry.competitor.lastName}</td>
                                                    <td>#${entry.competitor.bib}</td>
                                                    <td style="font-family: 'Courier New', monospace; font-weight: 700; font-size: 1.2rem; color: #667eea;">${entry.totalPoints} pts</td>
                                                    <td style="font-size: 0.85rem;">
                                                        ${entry.breakdown.map(b => `${b.raceName}: ${b.points}pts`).join(' | ')}
                                                    </td>
                                                </tr>
                                            `;
                                        }).join('')}
                                    </tbody>
                                </table>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        });
    }

    // Show races if selected or all
    if (selectedValue === 'all' || selectedValue.startsWith('race-')) {
        const racesToShow = selectedValue === 'all' 
            ? appData.races 
            : appData.races.filter(r => selectedValue === `race-${r.id}`);

        racesToShow.forEach(race => {
            if (race.results.length === 0) return;

            // Group results by division
            const resultsByDivision = {};
            race.results.forEach(result => {
                const competitor = appData.competitors.find(c => c.id === result.competitorId);
                if (competitor) {
                    const div = competitor.division || 'Unassigned';
                    if (!resultsByDivision[div]) {
                        resultsByDivision[div] = [];
                    }
                    resultsByDivision[div].push({ ...result, competitor });
                }
            });

            html += `
                <div class="result-heat">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                        <h3 style="margin: 0;">${race.name} - Race Results</h3>
                        <button onclick="deleteRace(${race.id})" style="padding: 5px 10px; background: #dc3545; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Delete</button>
                    </div>
                    ${Object.keys(resultsByDivision).sort().map((divisionName, divIdx) => {
                        const divisionResults = resultsByDivision[divisionName];
                        const sectionId = `race-${race.id}-div-${divIdx}`;
                        return `
                            <h4 style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 8px 12px; border-radius: 6px; margin-top: 15px; margin-bottom: 10px; cursor: pointer; user-select: none;" onclick="toggleResultsSection('${sectionId}')">
                                <span id="${sectionId}-icon">▼</span> ${divisionName} Division
                            </h4>
                            <div id="${sectionId}" class="result-table-wrapper">
                                <table class="result-table">
                                    <thead>
                                        <tr>
                                            <th>Place</th>
                                            <th>Competitor</th>
                                            <th>Bib</th>
                                            <th>Points</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${divisionResults.map((result, divIndex) => {
                                            const competitor = result.competitor;
                                            const points = Math.max(0, 10 - divIndex);
                                            return `
                                                <tr>
                                                    <td style="font-weight: 700; font-size: 1.2rem;">${divIndex + 1}</td>
                                                    <td>${competitor.firstName} ${competitor.lastName}</td>
                                                    <td>#${competitor.bib}</td>
                                                    <td style="font-family: 'Courier New', monospace; font-weight: 700; font-size: 1.2rem; color: #667eea;">${points} pts</td>
                                                </tr>
                                            `;
                                        }).join('')}
                                    </tbody>
                                </table>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        });
    }

    // Show Beach Flags if selected or all
    if (selectedValue === 'all' || selectedValue.startsWith('beachflags-')) {
        const beachFlagsToShow = selectedValue === 'all' 
            ? appData.beachFlags.filter(bf => bf.results)
            : appData.beachFlags.filter(bf => bf.results && selectedValue === `beachflags-${bf.id}`);

        beachFlagsToShow.forEach((event, eventIdx) => {
            // Create a map of place -> result for quick lookup
            const placeMap = {};
            event.results.forEach(result => {
                if (result.place !== null) {
                    placeMap[result.place] = result;
                }
            });

            // Always show places 1-20
            const rows = [];
            for (let place = 1; place <= 20; place++) {
                const result = placeMap[place];
                if (result) {
                    const competitor = appData.competitors.find(c => c.id === result.competitorId);
                    if (competitor) {
                        rows.push(`
                            <tr style="background-color: #d4edda;">
                                <td style="font-weight: 700; font-size: 1.2rem;">${place}</td>
                                <td>${competitor.firstName} ${competitor.lastName}</td>
                                <td>#${competitor.bib}</td>
                                <td>${competitor.division || 'N/A'}</td>
                            </tr>
                        `);
                    }
                } else {
                    // Empty slot for unplaced
                    rows.push(`
                        <tr style="color: #999;">
                            <td style="font-weight: 700; font-size: 1.2rem;">${place}</td>
                            <td>—</td>
                            <td>—</td>
                            <td>—</td>
                        </tr>
                    `);
                }
            }

            const sectionId = `beachflags-${event.id}-results`;
            html += `
                <div class="result-heat">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="cursor: pointer; user-select: none; margin: 0; flex: 1;" onclick="toggleResultsSection('${sectionId}')">
                            <span id="${sectionId}-icon">▼</span> ${event.name} - Beach Flags Results
                        </h3>
                        <button onclick="deleteBeachFlags(${event.id})" style="padding: 5px 10px; background: #dc3545; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Delete</button>
                    </div>
                    <div id="${sectionId}" class="result-table-wrapper">
                        <table class="result-table">
                            <thead>
                                <tr>
                                    <th>Place</th>
                                    <th>Competitor</th>
                                    <th>Bib</th>
                                    <th>Division</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rows.join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
        });
    }

    // Show Brackets if selected or all
    if (selectedValue === 'all' || selectedValue.startsWith('bracket-')) {
        const bracketsToShow = selectedValue === 'all' 
            ? appData.brackets
            : appData.brackets.filter(b => selectedValue === `bracket-${b.id}`);

        bracketsToShow.forEach(bracket => {
            const sectionId = `bracket-${bracket.id}-results`;
            const rounds = {};
            // Filter out play-in rounds (round 0) from results display
            const publishableMatches = bracket.matches.filter(m => m.round > 0);
            publishableMatches.forEach(match => {
                if (!rounds[match.round]) rounds[match.round] = [];
                rounds[match.round].push(match);
            });

            html += `
                <div class="result-heat">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <h3 style="cursor: pointer; user-select: none; margin: 0; flex: 1;" onclick="toggleResultsSection('${sectionId}')">
                            <span id="${sectionId}-icon">▼</span> ${bracket.name} - Bracket Results
                        </h3>
                        <button onclick="deleteBracket(${bracket.id})" style="padding: 5px 10px; background: #dc3545; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 0.85rem;">Delete</button>
                    </div>
                    <div id="${sectionId}">
                        <p style="margin-bottom: 10px; color: #6c757d; font-size: 0.9rem;">
                            ${bracket.type.replace('-', ' ').toUpperCase()} • ${bracket.size} competitors
                            ${bracket.division ? ` • Division: ${bracket.division}` : ''}
                        </p>
                        <div style="display: flex; gap: 30px; overflow-x: auto; padding: 20px 0;">
                            ${Object.keys(rounds).sort((a, b) => parseInt(a) - parseInt(b)).map(round => {
                                return `
                                    <div style="min-width: 200px;">
                                        <h4 style="margin-bottom: 15px;">${rounds[round][0].roundName}</h4>
                                        ${rounds[round].map(match => {
                                            const comp1 = match.competitor1 ? appData.competitors.find(c => c.id === match.competitor1) : null;
                                            const comp2 = match.competitor2 ? appData.competitors.find(c => c.id === match.competitor2) : null;
                                            return `
                                                <div style="border: 1px solid #ddd; border-radius: 4px; margin-bottom: 15px; background: white;">
                                                    <div style="padding: 8px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center; ${match.winner === match.competitor1 ? 'background: #d4edda; font-weight: bold;' : ''}">
                                                        <span>${comp1 ? `${comp1.firstName} ${comp1.lastName}` : 'TBD'}</span>
                                                        <span style="margin-left: 10px;">${match.score1 || ''}</span>
                                                    </div>
                                                    <div style="padding: 8px; display: flex; justify-content: space-between; align-items: center; ${match.winner === match.competitor2 ? 'background: #d4edda; font-weight: bold;' : ''}">
                                                        <span>${comp2 ? `${comp2.firstName} ${comp2.lastName}` : 'TBD'}</span>
                                                        <span style="margin-left: 10px;">${match.score2 || ''}</span>
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>
            `;
        });
    }


    if (html === '') {
        resultsList.innerHTML = '<p style="text-align: center; color: #6c757d; padding: 40px;">No results available</p>';
    } else {
        resultsList.innerHTML = html;
        // Collapse all sections by default
        collapseAllResults();
    }
}

function viewResults(heatId) {
    document.getElementById('resultsHeatFilter').value = heatId;
    switchTab('results');
}

function toggleResultsSection(sectionId) {
    const section = document.getElementById(sectionId);
    const icon = document.getElementById(sectionId + '-icon');
    if (section.style.display === 'none') {
        section.style.display = 'block';
        icon.textContent = '▼';
    } else {
        section.style.display = 'none';
        icon.textContent = '▶';
    }
}

function expandAllResults() {
    const resultsList = document.getElementById('resultsList');
    const sections = resultsList.querySelectorAll('[id$="-results"], [id*="-div-"]');
    sections.forEach(section => {
        section.style.display = 'block';
        const icon = document.getElementById(section.id + '-icon');
        if (icon) icon.textContent = '▼';
    });
}

function collapseAllResults() {
    const resultsList = document.getElementById('resultsList');
    const sections = resultsList.querySelectorAll('[id$="-results"], [id*="-div-"]');
    sections.forEach(section => {
        section.style.display = 'none';
        const icon = document.getElementById(section.id + '-icon');
        if (icon) icon.textContent = '▶';
    });
}

function toggleRaceSection(sectionId) {
    const section = document.getElementById(sectionId);
    const icon = document.getElementById(sectionId + '-icon');
    if (section.style.display === 'none') {
        section.style.display = 'block';
        icon.textContent = '▼';
    } else {
        section.style.display = 'none';
        icon.textContent = '▶';
    }
}

function expandAllRaces() {
    appData.races.forEach(race => {
        const section = document.getElementById(`race-${race.id}`);
        const icon = document.getElementById(`race-${race.id}-icon`);
        if (section) section.style.display = 'block';
        if (icon) icon.textContent = '▼';
    });
}

function collapseAllRaces() {
    appData.races.forEach(race => {
        const section = document.getElementById(`race-${race.id}`);
        const icon = document.getElementById(`race-${race.id}-icon`);
        if (section) section.style.display = 'none';
        if (icon) icon.textContent = '▶';
    });
}

function toggleRaceSection(sectionId) {
    const section = document.getElementById(sectionId);
    const icon = document.getElementById(sectionId + '-icon');
    if (section.style.display === 'none') {
        section.style.display = 'block';
        icon.textContent = '▼';
    } else {
        section.style.display = 'none';
        icon.textContent = '▶';
    }
}

function expandAllRaces() {
    appData.races.forEach(race => {
        const section = document.getElementById(`race-${race.id}`);
        const icon = document.getElementById(`race-${race.id}-icon`);
        if (section) section.style.display = 'block';
        if (icon) icon.textContent = '▼';
    });
}

function collapseAllRaces() {
    appData.races.forEach(race => {
        const section = document.getElementById(`race-${race.id}`);
        const icon = document.getElementById(`race-${race.id}-icon`);
        if (section) section.style.display = 'none';
        if (icon) icon.textContent = '▶';
    });
}

function toggleRaceSection(sectionId) {
    const section = document.getElementById(sectionId);
    const icon = document.getElementById(sectionId + '-icon');
    if (section.style.display === 'none') {
        section.style.display = 'block';
        icon.textContent = '▼';
    } else {
        section.style.display = 'none';
        icon.textContent = '▶';
    }
}

function expandAllRaces() {
    appData.races.forEach(race => {
        const section = document.getElementById(`race-${race.id}`);
        const icon = document.getElementById(`race-${race.id}-icon`);
        if (section) section.style.display = 'block';
        if (icon) icon.textContent = '▼';
    });
}

function collapseAllRaces() {
    appData.races.forEach(race => {
        const section = document.getElementById(`race-${race.id}`);
        const icon = document.getElementById(`race-${race.id}-icon`);
        if (section) section.style.display = 'none';
        if (icon) icon.textContent = '▶';
    });
}

// Race Management
function showCreateRaceForm() {
    document.getElementById('createRaceForm').style.display = 'block';
    renderRaceDivisionFilters();
}

function renderRaceDivisionFilters() {
    const container = document.getElementById('raceDivisionFilters');
    
    if (appData.event.divisions.length === 0) {
        container.innerHTML = '<p style="color: #6c757d; font-style: italic;">No divisions created yet. All competitors will be included.</p>';
        return;
    }
    
    container.innerHTML = '<p style="margin-bottom: 10px; font-weight: 600;">Filter by Division (optional - leave unchecked for all):</p>' +
        appData.event.divisions.map(division => `
            <label class="checkbox-label">
                <input type="checkbox" value="${division}" class="race-division-checkbox">
                ${division}
            </label>
        `).join('');
}

function hideCreateRaceForm() {
    document.getElementById('createRaceForm').style.display = 'none';
    document.getElementById('raceName').value = '';
}

function saveRace() {
    const raceName = document.getElementById('raceName').value.trim();
    if (!raceName) {
        alert('Please enter a race name');
        return;
    }
    
    const selectedDivisions = Array.from(document.querySelectorAll('.race-division-checkbox:checked'))
        .map(cb => cb.value);

    const race = {
        id: Date.now().toString(),
        name: raceName,
        divisions: selectedDivisions, // Empty array means all divisions
        results: []
    };

    appData.races.push(race);
    hideCreateRaceForm();
    renderRaces();
    saveToLocalStorage();
}

function renderRaces() {
    const container = document.getElementById('racesList');
    
    if (appData.races.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #6c757d; padding: 20px;">No races created yet</p>';
        return;
    }

    container.innerHTML = appData.races.map(race => {
        // Filter competitors by race divisions
        const eligibleCompetitors = race.divisions && race.divisions.length > 0
            ? appData.competitors.filter(c => race.divisions.includes(c.division))
            : appData.competitors;
        
        const divisionInfo = race.divisions && race.divisions.length > 0
            ? `<p style="color: #667eea; font-weight: 600; margin-bottom: 10px;">Divisions: ${race.divisions.join(', ')} (scored separately)</p>`
            : '<p style="color: #6c757d; margin-bottom: 10px;">All Divisions</p>';
        
        // Group competitors by division
        const competitorsByDivision = {};
        eligibleCompetitors.forEach(comp => {
            const div = comp.division || 'Unassigned';
            if (!competitorsByDivision[div]) {
                competitorsByDivision[div] = [];
            }
            competitorsByDivision[div].push(comp);
        });
        
        // Group results by division for separate scoring
        const resultsByDivision = {};
        race.results.forEach(result => {
            const competitor = appData.competitors.find(c => c.id === result.competitorId);
            if (competitor) {
                const div = competitor.division || 'Unassigned';
                if (!resultsByDivision[div]) {
                    resultsByDivision[div] = [];
                }
                resultsByDivision[div].push({ ...result, competitor });
            }
        });
        
        return `
        <div class="card" style="margin-bottom: 20px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                <h3 style="flex: 1; cursor: pointer; user-select: none;" onclick="toggleRaceSection('race-${race.id}')">
                    <span id="race-${race.id}-icon">▼</span> ${race.name}
                </h3>
                <div style="display: flex; gap: 8px;">
                    <button class="btn btn-secondary btn-small" onclick="editRace(${race.id})">Edit</button>
                    <button class="btn btn-danger btn-small" onclick="deleteRace('${race.id}')">Delete</button>
                </div>
            </div>
            
            <div id="race-${race.id}">
            ${divisionInfo}

            ${Object.keys(competitorsByDivision).sort().map(divisionName => {
                const divisionCompetitors = competitorsByDivision[divisionName];
                const divisionResults = resultsByDivision[divisionName] || [];
                
                return `
                    <div style="margin-bottom: 30px;">
                        <h4 style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 10px 15px; border-radius: 8px; margin-bottom: 10px;">
                            ${divisionName} Division
                        </h4>
                        
                        <div class="current-place" style="margin-bottom: 10px;">
                            <span>Next Place: </span>
                            <span class="place-number" style="font-size: 2rem; font-weight: 700; color: #667eea;">
                                ${divisionResults.length + 1}
                            </span>
                        </div>

                        <div class="number-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(80px, 1fr)); gap: 10px; margin: 20px 0;">
                            ${divisionCompetitors.map(comp => {
                                const alreadyPlaced = race.results.find(r => r.competitorId === comp.id);
                                return `
                                    <button 
                                        class="number-btn ${alreadyPlaced ? 'placed' : ''}" 
                                        onclick="placeCompetitorInRace('${race.id}', '${comp.id}')"
                                        ${alreadyPlaced ? 'disabled' : ''}
                                        title="${comp.firstName} ${comp.lastName} - ${comp.division}">
                                        ${comp.bib}
                                    </button>
                                `;
                            }).join('')}
                        </div>
                        
                        ${divisionResults.length > 0 ? `
                            <div style="margin-top: 20px;">
                                <h5 style="font-weight: 600; margin-bottom: 10px;">Results:</h5>
                                <div class="result-table-wrapper">
                                    <table class="result-table">
                                        <thead>
                                            <tr>
                                                <th>Place</th>
                                                <th>Bib</th>
                                                <th>Competitor</th>
                                                <th>Points</th>
                                                <th>Edit Results</th>
                                                <th>Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            ${divisionResults.map((result, divIndex) => {
                                                const competitor = result.competitor;
                                                const points = Math.max(0, 10 - divIndex);
                                                return `
                                                    <tr>
                                                        <td style="font-weight: 700; font-size: 1.2rem;">${divIndex + 1}</td>
                                                        <td>#${competitor.bib}</td>
                                                        <td>${competitor.firstName} ${competitor.lastName}</td>
                                                        <td style="font-weight: 700; color: #667eea;">${points} pts</td>
                                                        <td>
                                                            <div style="display: flex; gap: 5px; justify-content: center;">
                                                                <button class="btn btn-secondary btn-small" 
                                                                        onclick="moveRaceCompetitorInDivision('${race.id}', '${result.competitorId}', 'up')" 
                                                                        ${divIndex === 0 ? 'disabled' : ''}
                                                                        style="padding: 5px 10px;">▲</button>
                                                                <button class="btn btn-secondary btn-small" 
                                                                        onclick="moveRaceCompetitorInDivision('${race.id}', '${result.competitorId}', 'down')" 
                                                                        ${divIndex === divisionResults.length - 1 ? 'disabled' : ''}
                                                                        style="padding: 5px 10px;">▼</button>
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <button class="btn btn-danger btn-small" onclick="removeRaceResult('${race.id}', '${result.competitorId}')">Remove</button>
                                                        </td>
                                                    </tr>
                                                `;
                                            }).join('')}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('')}
            </div>
        </div>
    `;
    }).join('');
}

function placeCompetitorInRace(raceId, competitorId) {
    const race = appData.races.find(r => r.id === raceId);
    if (!race) return;

    const place = race.results.length + 1;
    race.results.push({
        competitorId,
        place,
        timestamp: Date.now()
    });
    
    // Initialize/update manual order
    if (!manualRaceOrders[raceId]) {
        manualRaceOrders[raceId] = [];
    }
    manualRaceOrders[raceId].push(competitorId);

    renderRaces();
    updateResults();
    saveToLocalStorage();
}

function removeRaceResult(raceId, competitorId) {
    if (!confirm('Remove this result?')) return;

    const race = appData.races.find(r => r.id === raceId);
    if (!race) return;

    race.results = race.results.filter(r => r.competitorId !== competitorId);
    
    // Renumber places
    race.results.forEach((result, index) => {
        result.place = index + 1;
    });
    
    // Update manual order
    if (manualRaceOrders[raceId]) {
        manualRaceOrders[raceId] = manualRaceOrders[raceId].filter(id => id !== competitorId);
    }

    renderRaces();
    updateResults();
    saveToLocalStorage();
}

function deleteRace(raceId) {
    if (!confirm('Are you sure you want to delete this race?')) return;
    
    appData.races = appData.races.filter(r => r.id !== raceId);
    delete manualRaceOrders[raceId];
    renderRaces();
    updateResults();
    saveToLocalStorage();
}

function editRace(raceId) {
    const race = appData.races.find(r => r.id == raceId);
    if (!race) return;
    
    // Pre-populate the form
    document.getElementById('raceName').value = race.name;
    document.getElementById('raceIdEdit').value = race.id;
    document.getElementById('raceFormTitle').textContent = 'Edit Race Event';
    
    // Check the appropriate divisions
    renderRaceDivisionFilters();
    if (race.divisions && race.divisions.length > 0) {
        race.divisions.forEach(div => {
            const checkbox = document.querySelector(`.race-division-checkbox[value="${div}"]`);
            if (checkbox) checkbox.checked = true;
        });
    }
    
    // Show the form
    document.getElementById('createRaceForm').style.display = 'block';
    
    // Change the save button to update mode
    const saveBtn = document.querySelector('#createRaceForm button[onclick="saveRace()"]');
    if (saveBtn) {
        saveBtn.textContent = 'Update Race';
        saveBtn.setAttribute('onclick', 'updateRace()');
    }
}

function updateRace() {
    const raceId = document.getElementById('raceIdEdit').value;
    const race = appData.races.find(r => r.id == raceId);
    if (!race) return;
    
    const raceName = document.getElementById('raceName').value.trim();
    if (!raceName) {
        alert('Please enter a race name');
        return;
    }
    
    const selectedDivisions = Array.from(document.querySelectorAll('.race-division-checkbox:checked'))
        .map(cb => cb.value);
    
    race.name = raceName;
    race.divisions = selectedDivisions;
    
    hideCreateRaceForm();
    renderRaces();
    updateResults();
    saveToLocalStorage();
    
    // Reset form
    document.getElementById('raceIdEdit').value = '';
    document.getElementById('raceFormTitle').textContent = 'Create Race Event';
    const saveBtn = document.querySelector('#createRaceForm button');
    if (saveBtn) {
        saveBtn.textContent = 'Create Race';
        saveBtn.setAttribute('onclick', 'saveRace()');
    }
}

// Multi-Event Management
function showCreateMultiEventForm() {
    document.getElementById('createMultiEventForm').style.display = 'block';
    updateMultiEventRacesList();
    renderMultiEventDivisionFilters();
}

function hideCreateMultiEventForm() {
    document.getElementById('createMultiEventForm').style.display = 'none';
    document.getElementById('multiEventName').value = '';
    document.getElementById('multiEventIdEdit').value = '';
    document.getElementById('pointSystem').value = '10-1';
    document.getElementById('customPointsContainer').style.display = 'none';
}

function toggleCustomPoints() {
    const system = document.getElementById('pointSystem').value;
    const container = document.getElementById('customPointsContainer');
    container.style.display = system === 'custom' ? 'block' : 'none';
}

function updateMultiEventRacesList() {
    const container = document.getElementById('multiEventRacesList');
    
    if (appData.races.length === 0) {
        container.innerHTML = '<p style="color: #6c757d;">No races available. Create races first.</p>';
        return;
    }
    
    container.innerHTML = appData.races.map(race => `
        <label class="checkbox-label">
            <input type="checkbox" value="${race.id}" class="multi-event-race-checkbox">
            ${race.name}
        </label>
    `).join('');
}

function renderMultiEventDivisionFilters() {
    const container = document.getElementById('multiEventDivisionFilters');
    
    if (appData.event.divisions.length === 0) {
        container.innerHTML = '<p style="color: #6c757d; font-style: italic;">No divisions created yet. All competitors will be included.</p>';
        return;
    }
    
    container.innerHTML = '<p style="margin-bottom: 10px; font-weight: 600;">Filter by Division (optional - leave unchecked for all):</p>' +
        appData.event.divisions.map(division => `
            <label class="checkbox-label">
                <input type="checkbox" value="${division}" class="multi-event-division-checkbox">
                ${division}
            </label>
        `).join('');
}

function saveMultiEvent() {
    // Check if we're in edit mode
    const editId = document.getElementById('multiEventIdEdit').value;
    if (editId) {
        updateMultiEvent();
        return;
    }
    
    const name = document.getElementById('multiEventName').value.trim();
    const pointSystem = document.getElementById('pointSystem').value;
    
    if (!name) {
        alert('Please enter a multi-event name');
        return;
    }
    
    const selectedRaces = Array.from(document.querySelectorAll('.multi-event-race-checkbox:checked'))
        .map(cb => cb.value);
    
    if (selectedRaces.length < 2) {
        alert('Please select at least 2 races');
        return;
    }
    
    const selectedDivisions = Array.from(document.querySelectorAll('.multi-event-division-checkbox:checked'))
        .map(cb => cb.value);
    
    let points = [];
    if (pointSystem === 'custom') {
        const customInput = document.getElementById('customPoints').value.trim();
        if (!customInput) {
            alert('Please enter custom points');
            return;
        }
        points = customInput.split(',').map(p => parseInt(p.trim())).filter(p => !isNaN(p));
        if (points.length === 0) {
            alert('Invalid custom points format');
            return;
        }
    } else {
        const max = parseInt(pointSystem.split('-')[0]);
        for (let i = 0; i < max; i++) {
            points.push(max - i);
        }
    }
    
    const multiEvent = {
        id: Date.now().toString(),
        name,
        raceIds: selectedRaces,
        divisions: selectedDivisions, // Empty array means all divisions
        points,
        pointSystem
    };
    
    appData.multiEvents.push(multiEvent);
    hideCreateMultiEventForm();
    renderMultiEvents();
    saveToLocalStorage();
}

function renderMultiEvents() {
    const container = document.getElementById('multiEventsList');
    
    if (appData.multiEvents.length === 0) {
        container.innerHTML = '<p style="text-align: center; color: #6c757d; padding: 20px;">No multi-events created yet</p>';
        return;
    }
    
    container.innerHTML = appData.multiEvents.map(multiEvent => {
        const divisionInfo = multiEvent.divisions && multiEvent.divisions.length > 0
            ? `<p style="color: #667eea; font-weight: 600; margin-bottom: 10px;">Divisions: ${multiEvent.divisions.join(', ')} (scored separately)</p>`
            : '<p style="color: #6c757d; margin-bottom: 10px;">All Divisions</p>';
        
        // Calculate standings by division
        const standingsByDivision = calculateMultiEventStandingsByDivision(multiEvent);
        
        return `
            <div class="card" style="margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                    <h3 style="flex: 1;">${multiEvent.name}</h3>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-small" onclick="editMultiEvent(${multiEvent.id})">Edit</button>
                        <button class="btn btn-danger btn-small" onclick="deleteMultiEvent('${multiEvent.id}')">Delete</button>
                    </div>
                </div>
                
                ${divisionInfo}
                
                <div style="margin-bottom: 15px;">
                    <strong>Included Races:</strong>
                    <ul style="margin: 5px 0; padding-left: 20px;">
                        ${multiEvent.raceIds.map(raceId => {
                            const race = appData.races.find(r => r.id === raceId);
                            return race ? `<li>${race.name}</li>` : '';
                        }).join('')}
                    </ul>
                </div>
                
                <div style="margin-bottom: 15px;">
                    <strong>Point System:</strong> ${multiEvent.points.join(', ')}
                </div>
                
                ${Object.keys(standingsByDivision).length > 0 ? `
                    ${Object.keys(standingsByDivision).sort().map(divisionName => {
                        const standings = standingsByDivision[divisionName];
                        return `
                            <div style="margin-bottom: 30px;">
                                <h4 style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 10px 15px; border-radius: 8px; margin-bottom: 10px;">
                                    ${divisionName} Division - Leaderboard
                                </h4>
                                <div class="result-table-wrapper">
                                    <table class="result-table">
                                        <thead>
                                            <tr>
                                                <th>Rank</th>
                                                <th>Bib</th>
                                                <th>Competitor</th>
                                                <th>Total Points</th>
                                                <th>Breakdown</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            ${standings.map((entry, index) => `
                                                <tr>
                                                    <td style="font-weight: 700; font-size: 1.2rem;">${index + 1}</td>
                                                    <td>#${entry.competitor.bib}</td>
                                                    <td>${entry.competitor.firstName} ${entry.competitor.lastName}</td>
                                                    <td style="font-family: 'Courier New', monospace; font-weight: 700; font-size: 1.2rem; color: #667eea;">${entry.totalPoints} pts</td>
                                                    <td style="font-size: 0.85rem;">
                                                        ${entry.breakdown.map(b => `${b.raceName}: ${b.points}pts`).join(' | ')}
                                                    </td>
                                                </tr>
                                            `).join('')}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        `;
                    }).join('')}
                ` : '<p style="color: #6c757d;">No results yet for the included races.</p>'}
            </div>
        `;
    }).join('');
}

function calculateMultiEventStandings(multiEvent) {
    const competitorPoints = new Map();
    
    // Calculate points for each competitor across all races
    multiEvent.raceIds.forEach(raceId => {
        const race = appData.races.find(r => r.id === raceId);
        if (!race || race.results.length === 0) return;
        
        race.results.forEach((result, index) => {
            const competitor = appData.competitors.find(c => c.id === result.competitorId);
            if (!competitor) return;
            
            const points = multiEvent.points[index] || 0;
            
            if (!competitorPoints.has(result.competitorId)) {
                competitorPoints.set(result.competitorId, {
                    competitor,
                    totalPoints: 0,
                    breakdown: []
                });
            }
            
            const entry = competitorPoints.get(result.competitorId);
            entry.totalPoints += points;
            entry.breakdown.push({
                raceName: race.name,
                place: index + 1,
                points
            });
        });
    });
    
    // Convert to array and sort by total points
    const standings = Array.from(competitorPoints.values());
    standings.sort((a, b) => b.totalPoints - a.totalPoints);
    
    return standings;
}

function calculateMultiEventStandingsByDivision(multiEvent) {
    const standingsByDivision = {};
    
    // Filter divisions if specified
    const targetDivisions = multiEvent.divisions && multiEvent.divisions.length > 0
        ? multiEvent.divisions
        : appData.event.divisions.length > 0 ? appData.event.divisions : ['All'];
    
    targetDivisions.forEach(divisionName => {
        const competitorPoints = new Map();
        
        // Calculate points for each competitor in this division across all races
        multiEvent.raceIds.forEach(raceId => {
            const race = appData.races.find(r => r.id === raceId);
            if (!race || race.results.length === 0) return;
            
            // Group race results by division for proper point calculation
            const resultsByDivision = {};
            race.results.forEach(result => {
                const competitor = appData.competitors.find(c => c.id === result.competitorId);
                if (competitor) {
                    const div = competitor.division || 'Unassigned';
                    if (!resultsByDivision[div]) {
                        resultsByDivision[div] = [];
                    }
                    resultsByDivision[div].push({ ...result, competitor });
                }
            });
            
            // Get results for this specific division
            const divisionResults = resultsByDivision[divisionName] || [];
            
            divisionResults.forEach((result, divIndex) => {
                const competitor = result.competitor;
                if (!competitor) return;
                
                // Filter by multi-event division if specified
                if (multiEvent.divisions && multiEvent.divisions.length > 0) {
                    if (!multiEvent.divisions.includes(competitor.division)) return;
                }
                
                const points = multiEvent.points[divIndex] || 0;
                
                if (!competitorPoints.has(result.competitorId)) {
                    competitorPoints.set(result.competitorId, {
                        competitor,
                        totalPoints: 0,
                        breakdown: []
                    });
                }
                
                const entry = competitorPoints.get(result.competitorId);
                entry.totalPoints += points;
                entry.breakdown.push({
                    raceName: race.name,
                    place: divIndex + 1,
                    points
                });
            });
        });
        
        if (competitorPoints.size > 0) {
            // Convert to array and sort by total points
            const standings = Array.from(competitorPoints.values());
            standings.sort((a, b) => b.totalPoints - a.totalPoints);
            standingsByDivision[divisionName] = standings;
        }
    });
    
    return standingsByDivision;
}

function deleteMultiEvent(multiEventId) {
    if (!confirm('Are you sure you want to delete this multi-event?')) return;
    
    appData.multiEvents = appData.multiEvents.filter(me => me.id !== multiEventId);
    renderMultiEvents();
    updateResults();
    saveToLocalStorage();
}

function editMultiEvent(multiEventId) {
    const multiEvent = appData.multiEvents.find(me => me.id == multiEventId);
    if (!multiEvent) return;
    
    // Pre-populate the form
    document.getElementById('multiEventName').value = multiEvent.name;
    document.getElementById('multiEventIdEdit').value = multiEvent.id;
    
    // Set point system
    const pointsStr = multiEvent.points.join(',');
    let matchedSystem = false;
    
    if (pointsStr === '10,9,8,7,6,5,4,3,2,1') {
        document.getElementById('pointSystem').value = '10-1';
        matchedSystem = true;
    } else if (pointsStr === '15,14,13,12,11,10,9,8,7,6,5,4,3,2,1') {
        document.getElementById('pointSystem').value = '15-1';
        matchedSystem = true;
    } else if (pointsStr === '20,19,18,17,16,15,14,13,12,11,10,9,8,7,6,5,4,3,2,1') {
        document.getElementById('pointSystem').value = '20-1';
        matchedSystem = true;
    } else {
        document.getElementById('pointSystem').value = 'custom';
        document.getElementById('customPointsContainer').style.display = 'block';
        document.getElementById('customPoints').value = pointsStr;
        matchedSystem = true;
    }
    
    // Show the form
    updateMultiEventRacesList();
    
    // Check the appropriate races
    if (multiEvent.raceIds && multiEvent.raceIds.length > 0) {
        multiEvent.raceIds.forEach(raceId => {
            const checkbox = document.querySelector(`.multi-event-race-checkbox[value="${raceId}"]`);
            if (checkbox) checkbox.checked = true;
        });
    }
    
    // Render and check divisions
    renderMultiEventDivisionFilters();
    if (multiEvent.divisions && multiEvent.divisions.length > 0) {
        multiEvent.divisions.forEach(div => {
            const checkbox = document.querySelector(`.multi-event-division-checkbox[value="${div}"]`);
            if (checkbox) checkbox.checked = true;
        });
    }
    
    document.getElementById('createMultiEventForm').style.display = 'block';
}

function updateMultiEvent() {
    const multiEventId = document.getElementById('multiEventIdEdit').value;
    const multiEvent = appData.multiEvents.find(me => me.id == multiEventId);
    if (!multiEvent) return;
    
    const name = document.getElementById('multiEventName').value.trim();
    const pointSystem = document.getElementById('pointSystem').value;
    
    if (!name) {
        alert('Please enter a multi-event name');
        return;
    }
    
    const selectedRaces = Array.from(document.querySelectorAll('.multi-event-race-checkbox:checked'))
        .map(cb => cb.value);
    
    if (selectedRaces.length < 2) {
        alert('Please select at least 2 races');
        return;
    }
    
    const selectedDivisions = Array.from(document.querySelectorAll('.multi-event-division-checkbox:checked'))
        .map(cb => cb.value);
    
    let points = [];
    if (pointSystem === 'custom') {
        const customInput = document.getElementById('customPoints').value.trim();
        if (!customInput) {
            alert('Please enter custom points');
            return;
        }
        points = customInput.split(',').map(p => parseInt(p.trim())).filter(p => !isNaN(p));
        if (points.length === 0) {
            alert('Invalid custom points format');
            return;
        }
    } else {
        const [max, min] = pointSystem.split('-').map(Number);
        for (let i = max; i >= min; i--) {
            points.push(i);
        }
    }
    
    // Update the multi-event
    multiEvent.name = name;
    multiEvent.raceIds = selectedRaces;
    multiEvent.divisions = selectedDivisions;
    multiEvent.points = points;
    
    hideCreateMultiEventForm();
    renderMultiEvents();
    updateResults();
    saveToLocalStorage();
}

// ===== GOOGLE SHEETS INTEGRATION =====

// Initialize OAuth
function initializeOAuth() {
    if (!googleSheetsConfig.clientId) return;
    
    // Load Google Identity Services library
    if (!window.google?.accounts) {
        console.log('Loading Google Identity Services...');
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = () => {
            gisInited = true;
            initTokenClient();
        };
        document.head.appendChild(script);
    } else {
        gisInited = true;
        initTokenClient();
    }
}

function initTokenClient() {
    if (!gisInited || !googleSheetsConfig.clientId) return;
    
    tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: googleSheetsConfig.clientId,
        scope: 'https://www.googleapis.com/auth/spreadsheets',
        ux_mode: 'popup',
        callback: (response) => {
            if (response.error) {
                console.error('OAuth error:', response);
                alert(`Authentication failed: ${response.error}`);
                return;
            }
            
            oauthToken = response.access_token;
            localStorage.setItem('googleOAuthToken', oauthToken);
            updateAuthUI();
            alert('✅ Successfully signed in to Google!');
        },
        error_callback: (error) => {
            console.error('OAuth initialization error:', error);
            alert(`OAuth initialization failed: ${error.message || error.type}`);
        }
    });
    
    updateAuthUI();
}

function signInWithGoogle() {
    if (!tokenClient) {
        alert('OAuth not initialized. Please save your configuration first.');
        return;
    }
    
    // Request an access token
    tokenClient.requestAccessToken({ prompt: 'consent' });
}

function signOutFromGoogle() {
    if (oauthToken) {
        // Revoke the token
        google.accounts.oauth2.revoke(oauthToken, () => {
            console.log('Token revoked');
        });
    }
    
    oauthToken = null;
    localStorage.removeItem('googleOAuthToken');
    updateAuthUI();
    alert('✅ Signed out from Google');
}

function updateAuthUI() {
    const signInBtn = document.getElementById('signInGoogleBtn');
    const signOutBtn = document.getElementById('signOutGoogleBtn');
    const authStatus = document.getElementById('oauthStatus');
    
    if (!signInBtn || !signOutBtn || !authStatus) return;
    
    if (oauthToken) {
        signInBtn.style.display = 'none';
        signOutBtn.style.display = 'inline-block';
        authStatus.textContent = '✅ Signed in';
        authStatus.style.color = '#28a745';
    } else {
        signInBtn.style.display = 'inline-block';
        signOutBtn.style.display = 'none';
        authStatus.textContent = '❌ Not signed in';
        authStatus.style.color = '#dc3545';
    }
}

function toggleGSheetsConfig() {
    const config = document.getElementById('gsheetsConfig');
    if (config.style.display === 'none') {
        config.style.display = 'block';
        config.scrollIntoView({ behavior: 'smooth' });
    } else {
        config.style.display = 'none';
    }
}

function toggleMethodFields() {
    const method = document.getElementById('gsheetsMethod').value;
    const webappConfig = document.getElementById('webappConfig');
    const oauthConfig = document.getElementById('oauthConfig');
    
    if (method === 'webapp') {
        webappConfig.style.display = 'block';
        oauthConfig.style.display = 'none';
    } else {
        webappConfig.style.display = 'none';
        oauthConfig.style.display = 'block';
    }
}

function loadGSheetsConfig() {
    const saved = localStorage.getItem('googleSheetsConfig');
    if (saved) {
        try {
            googleSheetsConfig = JSON.parse(saved);
            
            // Set method selector
            const methodSelect = document.getElementById('gsheetsMethod');
            if (methodSelect) {
                methodSelect.value = googleSheetsConfig.method || 'webapp';
                toggleMethodFields();
            }
            
            // Load saved values
            document.getElementById('gsheetsWebAppUrl').value = googleSheetsConfig.webAppUrl || '';
            document.getElementById('gsheetsSpreadsheetId').value = googleSheetsConfig.spreadsheetId || '';
            document.getElementById('gsheetsClientId').value = googleSheetsConfig.clientId || '';
        } catch (e) {
            console.error('Error loading Google Sheets config:', e);
        }
    }
    
    // Load saved OAuth token
    const savedToken = localStorage.getItem('googleOAuthToken');
    if (savedToken) {
        oauthToken = savedToken;
        updateAuthUI();
    }
}

function saveGSheetsConfig() {
    googleSheetsConfig.method = document.getElementById('gsheetsMethod').value;
    googleSheetsConfig.webAppUrl = document.getElementById('gsheetsWebAppUrl').value.trim();
    googleSheetsConfig.spreadsheetId = document.getElementById('gsheetsSpreadsheetId').value.trim();
    googleSheetsConfig.clientId = document.getElementById('gsheetsClientId').value.trim();
    
    if (googleSheetsConfig.method === 'webapp' && !googleSheetsConfig.webAppUrl) {
        alert('Please enter the Web App URL');
        return;
    }
    
    if (googleSheetsConfig.method === 'oauth' && (!googleSheetsConfig.spreadsheetId || !googleSheetsConfig.clientId)) {
        alert('Please enter both Spreadsheet ID and OAuth Client ID');
        return;
    }
    
    localStorage.setItem('googleSheetsConfig', JSON.stringify(googleSheetsConfig));
    
    // Initialize OAuth if needed
    if (googleSheetsConfig.method === 'oauth' && googleSheetsConfig.clientId) {
        initializeOAuth();
    }
    
    alert('✅ Google Sheets configuration saved!');
}

async function testGSheetsConnection() {
    const btn = document.getElementById('testGSheetsBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Testing...';
    
    try {
        if (googleSheetsConfig.method === 'webapp') {
            if (!googleSheetsConfig.webAppUrl) {
                alert('Please save Web App URL first');
                return;
            }
            
            const testData = {
                sheetName: 'Test',
                values: [['Test', 'Connection'], ['Status', 'OK']]
            };
            
            const response = await fetch(googleSheetsConfig.webAppUrl, {
                method: 'POST',
                mode: 'no-cors',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(testData)
            });
            
            const result = await response.text();
            console.log('Response:', result);
            
            try {
                const jsonResult = JSON.parse(result);
                if (jsonResult.success) {
                    alert('✅ Web App connection successful!\n\nYour spreadsheet should now have a "Test" sheet.');
                } else {
                    alert(`❌ Connection failed:\n${jsonResult.error}`);
                }
            } catch (e) {
                console.error('Parse error:', e);
                alert(`❌ Error parsing response: ${e.message}\nResponse: ${result.substring(0, 200)}`);
            }
        } else {
            if (!oauthToken) {
                alert('Please sign in with Google first');
                return;
            }
            
            if (!googleSheetsConfig.spreadsheetId) {
                alert('Please save configuration first');
                return;
            }
            
            const response = await fetch(
                `https://sheets.googleapis.com/v4/spreadsheets/${googleSheetsConfig.spreadsheetId}`,
                {
                    headers: {
                        'Authorization': `Bearer ${oauthToken}`
                    }
                }
            );
            
            if (response.ok) {
                const data = await response.json();
                alert(`✅ Connection successful!\n\nSpreadsheet: ${data.properties.title}\nSheets found: ${data.sheets.length}`);
            } else {
                const error = await response.json();
                let errorMsg = error.error?.message || 'Unknown error';
                
                if (response.status === 401) {
                    errorMsg = 'Authentication expired. Please sign in again.';
                    oauthToken = null;
                    localStorage.removeItem('googleOAuthToken');
                    updateAuthUI();
                } else if (response.status === 403) {
                    errorMsg += '\n\n⚠️ Make sure the spreadsheet is shared with your Google account or set to "Anyone with link can edit".';
                } else if (response.status === 404) {
                    errorMsg = 'Spreadsheet not found. Check the Spreadsheet ID.';
                }
                
                alert(`❌ Connection failed (${response.status}):\n\n${errorMsg}`);
            }
        }
    } catch (error) {
        alert(`❌ Connection error:\n${error.message}\n\nCheck browser console (F12) for details.`);
    } finally {
        btn.disabled = false;
        btn.textContent = '🔗 Test Connection';
    }
}

async function publishToGoogleSheets() {
    const validConfig = (googleSheetsConfig.method === 'webapp' && googleSheetsConfig.webAppUrl) ||
                       (googleSheetsConfig.method === 'oauth' && oauthToken && googleSheetsConfig.spreadsheetId);
    
    if (!validConfig) {
        document.getElementById('gsheetsConfig').style.display = 'block';
        document.getElementById('gsheetsConfig').scrollIntoView({ behavior: 'smooth' });
        if (googleSheetsConfig.method === 'oauth' && !oauthToken) {
            alert('⚙️ Please sign in with Google first');
        } else {
            alert('⚙️ Please configure Google Sheets first:\n\n1. Select a method (Web App or OAuth)\n2. Fill in the required fields\n3. Click "Save Configuration"\n4. Sign in with Google (if using OAuth)\n5. Click "Test Connection" to verify');
        }
        return;
    }
    
    const btn = document.getElementById('publishToSheetsBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Publishing...';
    
    try {
        console.log('=== GOOGLE SHEETS PUBLISH START ===');
        console.log('Method:', googleSheetsConfig.method);
        console.log('Competitors:', appData.competitors.length);
        console.log('Races:', appData.races.length);
        console.log('Beach Flags:', appData.beachFlags.length);
        console.log('Brackets:', appData.brackets.length);
        
        // For each Beach Flags event, create/update a sheet
        for (let i = 0; i < appData.beachFlags.length; i++) {
            if (appData.beachFlags[i].results) {
                btn.textContent = `⏳ Publishing ${appData.beachFlags[i].name}...`;
                await publishBeachFlagsToFixedSheet(appData.beachFlags[i]);
            }
        }
        
        // For each bracket, create/update a sheet
        for (let i = 0; i < appData.brackets.length; i++) {
            console.log(`Publishing bracket ${i + 1}/${appData.brackets.length}: ${appData.brackets[i].name}`);
            btn.textContent = `⏳ Publishing ${appData.brackets[i].name}...`;
            try {
                await publishBracketToFixedSheet(appData.brackets[i]);
                console.log(`✅ Successfully published bracket: ${appData.brackets[i].name}`);
            } catch (err) {
                console.error(`❌ Failed to publish bracket ${appData.brackets[i].name}:`, err);
                throw err;
            }
        }
        
        // For each race, create/update a sheet with fixed positions
        for (let i = 0; i < appData.races.length; i++) {
            btn.textContent = `⏳ Publishing ${appData.races[i].name}...`;
            await publishRaceToFixedSheet(appData.races[i]);
        }
        
        // For each multi-event, create/update a sheet with fixed positions
        for (let i = 0; i < appData.multiEvents.length; i++) {
            btn.textContent = `⏳ Publishing ${appData.multiEvents[i].name}...`;
            await publishMultiEventToFixedSheet(appData.multiEvents[i]);
        }
        
        console.log('\n=== PUBLISH COMPLETE ===');
        alert('✅ Successfully published all data to Google Sheets!\n\nBeach Flags, Brackets, Races, and Multi-Events updated with fixed cell positions for vMix.');
    } catch (error) {
        console.error('❌ PUBLISH ERROR:', error);
        console.error('Error details:', {
            message: error.message,
            stack: error.stack,
            name: error.name
        });
        
        let errorMessage = error.message || 'Unknown error';
        let helpText = '';
        
        if (errorMessage.includes('403') || errorMessage.includes('Forbidden')) {
            helpText = '\n\n🔧 For Web App:\n• Redeploy with "Who has access: Anyone"\n• Make sure you authorized the script\n\n🔧 For API Key:\n• Share spreadsheet: Anyone with link → Editor\n• API Key restrictions: Set to "None"';
        } else if (errorMessage.includes('404')) {
            helpText = '\n\n🔧 Check:\n• Spreadsheet ID is correct\n• Spreadsheet exists and is accessible';
        } else if (errorMessage.includes('401') || errorMessage.includes('unauthorized')) {
            helpText = '\n\n🔧 Check:\n• API Key is valid\n• API Key isn\'t expired or restricted';
        } else if (errorMessage.includes('Failed to fetch') || errorMessage.includes('NetworkError')) {
            helpText = '\n\n🔧 Check:\n• Web App URL is correct\n• You have internet connection\n• Web App is deployed (not just saved)';
        }
        
        alert(`❌ Error publishing to Google Sheets:\n${errorMessage}${helpText}\n\nOpen browser console (F12) for detailed logs.`);
    } finally {
        btn.disabled = false;
        btn.textContent = '📤 Publish to Sheets';
    }
}

async function publishCompetitorsSheet() {
    const sheetName = 'Competitors';
    
    const headers = ['Bib', 'First Name', 'Last Name', 'Division', 'Location', 'Age'];
    const rows = appData.competitors.map(comp => [
        comp.bib,
        comp.firstName,
        comp.lastName,
        comp.division || '',
        comp.location || '',
        comp.age || ''
    ]);
    
    await updateGoogleSheet(sheetName, [headers, ...rows]);
}

async function publishBeachFlagsToFixedSheet(event) {
    const sheetName = event.name.substring(0, 100); // Sheet name limit
    
    // Create a fixed structure with 20 rows
    const MAX_POSITIONS = 20;
    const rows = [];
    
    // Division and Event Name header
    rows.push([event.name, '', '', '']);
    
    // Column headers
    rows.push(['Place', 'Bib', 'First Name', 'Last Name']);
    
    // Get sorted results
    const sortedResults = event.results
        .filter(r => r.place !== null)
        .sort((a, b) => a.place - b.place);
    
    // Always create MAX_POSITIONS rows
    for (let i = 0; i < MAX_POSITIONS; i++) {
        if (i < sortedResults.length) {
            // We have data for this position
            const result = sortedResults[i];
            const competitor = appData.competitors.find(c => c.id === result.competitorId);
            if (competitor) {
                rows.push([
                    result.place,
                    competitor.bib,
                    competitor.firstName,
                    competitor.lastName
                ]);
            } else {
                rows.push([i + 1, '', '', '']);
            }
        } else {
            // Empty placeholder row - keeps cell positions fixed
            rows.push([i + 1, '', '', '']);
        }
    }
    
    await updateGoogleSheet(sheetName, rows);
}

async function publishRaceToFixedSheet(race) {
    const sheetName = race.name.substring(0, 100); // Sheet name limit
    
    // Create a fixed structure with 20 rows per division (adjust as needed)
    const MAX_POSITIONS = 20;
    const rows = [];
    
    // Group results by division
    const resultsByDivision = {};
    race.results.forEach(result => {
        const competitor = appData.competitors.find(c => c.id === result.competitorId);
        if (competitor) {
            const div = competitor.division || 'Unassigned';
            if (!resultsByDivision[div]) {
                resultsByDivision[div] = [];
            }
            resultsByDivision[div].push({ ...result, competitor });
        }
    });
    
    // Add each division with fixed row count
    const divisions = Object.keys(resultsByDivision).sort();
    divisions.forEach((divisionName, divIndex) => {
        // Division and Event Name header
        rows.push([`${race.name} - ${divisionName}`, '', '', '', '', '']);
        
        // Column headers
        rows.push(['Place', 'Bib', 'First Name', 'Last Name', 'Points', 'Division']);
        
        const divisionResults = resultsByDivision[divisionName];
        
        // Always create MAX_POSITIONS rows for this division
        for (let i = 0; i < MAX_POSITIONS; i++) {
            if (i < divisionResults.length) {
                // We have data for this position
                const result = divisionResults[i];
                const competitor = result.competitor;
                const points = Math.max(0, 10 - i);
                rows.push([
                    i + 1,
                    competitor.bib,
                    competitor.firstName,
                    competitor.lastName,
                    points,
                    divisionName
                ]);
            } else {
                // Empty placeholder row - keeps cell positions fixed
                rows.push([
                    i + 1,
                    '',
                    '',
                    '',
                    '',
                    divisionName
                ]);
            }
        }
        
        // Add a blank row between divisions (except after the last one)
        if (divIndex < divisions.length - 1) {
            rows.push(['', '', '', '', '', '']);
        }
    });
    
    // If no results yet, create empty structure
    if (rows.length === 0) {
        rows.push([`${race.name}`, '', '', '', '', '']);
        rows.push(['Place', 'Bib', 'First Name', 'Last Name', 'Points', 'Division']);
        for (let i = 0; i < MAX_POSITIONS; i++) {
            rows.push([i + 1, '', '', '', '', '']);
        }
    }
    
    await updateGoogleSheet(sheetName, rows);
}

async function publishMultiEventToFixedSheet(multiEvent) {
    const sheetName = multiEvent.name.substring(0, 100);
    const MAX_POSITIONS = 20;
    const rows = [];
    
    // Get standings by division
    const standingsByDivision = calculateMultiEventStandingsByDivision(multiEvent);
    
    // Add each division with fixed row count
    const divisions = Object.keys(standingsByDivision).sort();
    
    divisions.forEach((divisionName, divIndex) => {
        // Division and Event Name header
        rows.push([`${multiEvent.name} - ${divisionName}`, '', '', '', '', '']);
        
        // Column headers
        rows.push(['Rank', 'Bib', 'First Name', 'Last Name', 'Total Points', 'Division']);
        
        const divisionStandings = standingsByDivision[divisionName];
        
        // Always create MAX_POSITIONS rows for this division
        for (let i = 0; i < MAX_POSITIONS; i++) {
            if (i < divisionStandings.length) {
                // We have data for this position
                const entry = divisionStandings[i];
                rows.push([
                    i + 1,
                    entry.competitor.bib,
                    entry.competitor.firstName,
                    entry.competitor.lastName,
                    entry.totalPoints,
                    divisionName
                ]);
            } else {
                // Empty placeholder row - keeps cell positions fixed
                rows.push([
                    i + 1,
                    '',
                    '',
                    '',
                    '',
                    divisionName
                ]);
            }
        }
        
        // Add a blank row between divisions (except after the last one)
        if (divIndex < divisions.length - 1) {
            rows.push(['', '', '', '', '', '']);
        }
    });
    
    // If no results yet, create empty structure with header
    if (rows.length === 0) {
        rows.push(['Rank', 'Bib', 'First Name', 'Last Name', 'Total Points', 'Division']);
        for (let i = 0; i < MAX_POSITIONS; i++) {
            rows.push([i + 1, '', '', '', '', '']);
        }
    }
    
    await updateGoogleSheet(sheetName, rows);
}

async function publishBracketToFixedSheet(bracket) {
    console.log('=== PUBLISHING BRACKET ===');
    console.log('Bracket name:', bracket.name);
    console.log('Bracket matches:', bracket.matches.length);
    
    const sheetName = bracket.name.substring(0, 100);
    console.log('Sheet name:', sheetName);
    
    // Create a 2D array with enough space (100 rows x 50 columns for very large brackets)
    const rows = Array(100).fill(null).map(() => Array(50).fill(''));
    
    // Filter out play-in matches (round 0) for publishing
    const publishableMatches = bracket.matches.filter(m => m.round > 0);
    
    // Group matches by round (excluding play-in)
    const rounds = {};
    let finalRound = 0;
    publishableMatches.forEach(match => {
        if (!rounds[match.round]) rounds[match.round] = [];
        rounds[match.round].push(match);
        if (match.round > finalRound) finalRound = match.round;
    });
    
    console.log('Publishable rounds:', Object.keys(rounds).length, 'Final round:', finalRound);
    console.log('Play-in matches excluded from publish');
    
    // Find the tournament winner (winner of the final match)
    let tournamentWinner = null;
    if (rounds[finalRound] && rounds[finalRound][0]) {
        const finalMatch = rounds[finalRound][0];
        if (finalMatch.winner) {
            tournamentWinner = appData.competitors.find(c => c.id === finalMatch.winner);
        }
    }
    
    // A2: Tournament Winner
    if (tournamentWinner) {
        rows[1][0] = `🏆 ${tournamentWinner.firstName} ${tournamentWinner.lastName}`;
        console.log('Tournament winner:', tournamentWinner.firstName, tournamentWinner.lastName);
    } else {
        rows[1][0] = '🏆 TBD';
        console.log('No tournament winner yet');
    }
    
    // Process rounds from final (highest round) to first (round 1)
    // Column mapping: Final=B/C, Semi-Final=D/E, Quarter-Final=F/G, etc.
    const sortedRounds = Object.keys(rounds).sort((a, b) => parseInt(b) - parseInt(a));
    
    sortedRounds.forEach((roundNum, roundIndex) => {
        const matches = rounds[roundNum].sort((a, b) => a.id - b.id); // Sort matches by ID to ensure consistent order
        const scoreCol = roundIndex * 2 + 1; // Final scores=B(1), Semi scores=D(3), Quarter scores=F(5), etc.
        const nameCol = roundIndex * 2 + 2;  // Final names=C(2), Semi names=E(4), Quarter names=G(6), etc.
        
        console.log(`Round ${roundNum} (${matches[0].roundName}): ${matches.length} matches, cols score=${scoreCol} name=${nameCol}`);
        
        matches.forEach((match, matchIndex) => {
            // Calculate starting row for this match (2 rows per match, no gaps)
            // Final: rows 1-2 
            // Semi-finals: rows 1-2 and 3-4
            // Quarter-finals: rows 1-2, 3-4, 5-6, 7-8
            const startRow = 1 + (matchIndex * 2);
            
            // Make sure we don't exceed array bounds
            if (startRow >= rows.length || startRow + 1 >= rows.length) {
                console.warn(`Row ${startRow} out of bounds, skipping match`);
                return;
            }
            
            const comp1 = match.competitor1 ? appData.competitors.find(c => c.id === match.competitor1) : null;
            const comp2 = match.competitor2 ? appData.competitors.find(c => c.id === match.competitor2) : null;
            
            // Place scores and names (scores in col B/D/F, names in col C/E/G)
            rows[startRow][scoreCol] = match.score1 || '';
            rows[startRow][nameCol] = comp1 ? `${comp1.firstName} ${comp1.lastName}` : 'TBD';
            
            rows[startRow + 1][scoreCol] = match.score2 || '';
            rows[startRow + 1][nameCol] = comp2 ? `${comp2.firstName} ${comp2.lastName}` : 'TBD';
            
            console.log(`  Match ${matchIndex + 1}: Row ${startRow}-${startRow + 1}, ${comp1?.firstName || 'TBD'} (${match.score1 || '-'}) vs ${comp2?.firstName || 'TBD'} (${match.score2 || '-'})`);
        });
    });
    
    console.log('Calling updateGoogleSheet with', rows.length, 'rows');
    
    // Trim rows - only send rows that have data
    let lastRowWithData = 0;
    for (let i = rows.length - 1; i >= 0; i--) {
        if (rows[i].some(cell => cell !== '')) {
            lastRowWithData = i;
            break;
        }
    }
    const trimmedRows = rows.slice(0, lastRowWithData + 1);
    
    // Trim columns - find max column used
    let maxCol = 0;
    trimmedRows.forEach(row => {
        for (let i = row.length - 1; i >= 0; i--) {
            if (row[i] !== '') {
                maxCol = Math.max(maxCol, i);
                break;
            }
        }
    });
    
    // Trim each row to maxCol + 1
    const finalRows = trimmedRows.map(row => row.slice(0, maxCol + 1));
    
    console.log(`Trimmed from ${rows.length}x${rows[0].length} to ${finalRows.length}x${maxCol + 1}`);
    
    await updateGoogleSheet(sheetName, finalRows);
    console.log('✅ Bracket published successfully');
}

async function publishRaceSheet(race) {
    const sheetName = race.name.substring(0, 100); // Sheet name limit
    
    // Group by division for separate scoring
    const resultsByDivision = {};
    race.results.forEach(result => {
        const competitor = appData.competitors.find(c => c.id === result.competitorId);
        if (competitor) {
            const div = competitor.division || 'Unassigned';
            if (!resultsByDivision[div]) {
                resultsByDivision[div] = [];
            }
            resultsByDivision[div].push({ ...result, competitor });
        }
    });
    
    const rows = [];
    
    // Add each division's results
    Object.keys(resultsByDivision).sort().forEach(divisionName => {
        rows.push([`${divisionName} Division`, '', '', '', '']); // Division header
        rows.push(['Place', 'Bib', 'First Name', 'Last Name', 'Points']); // Headers
        
        resultsByDivision[divisionName].forEach((result, divIndex) => {
            const competitor = result.competitor;
            const points = Math.max(0, 10 - divIndex);
            rows.push([
                divIndex + 1,
                competitor.bib,
                competitor.firstName,
                competitor.lastName,
                points
            ]);
        });
        
        rows.push(['', '', '', '', '']); // Blank row between divisions
    });
    
    await updateGoogleSheet(sheetName, rows);
}

async function publishMultiEventSheet(multiEvent) {
    const sheetName = multiEvent.name.substring(0, 100);
    const standings = calculateMultiEventStandings(multiEvent);
    
    const headers = ['Rank', 'Bib', 'First Name', 'Last Name', 'Total Points', 'Breakdown'];
    const rows = standings.map((entry, index) => {
        const breakdown = entry.breakdown.map(b => `${b.raceName}: ${b.points}pts`).join(' | ');
        return [
            index + 1,
            entry.competitor.bib,
            entry.competitor.firstName,
            entry.competitor.lastName,
            entry.totalPoints,
            breakdown
        ];
    });
    
    await updateGoogleSheet(sheetName, [headers, ...rows]);
}

async function publishHeatSheet(heat) {
    const sheetName = `Heat ${heat.heatNumber}`;
    const sorted = [...heat.competitors].sort((a, b) => b.totalScore - a.totalScore);
    
    const headers = ['Rank', 'Bib', 'First Name', 'Last Name', 'Jersey', 'Score'];
    const rows = sorted.map((hc, index) => {
        const competitor = appData.competitors.find(c => c.id === hc.competitorId);
        if (!competitor) return null;
        return [
            index + 1,
            competitor.bib,
            competitor.firstName,
            competitor.lastName,
            hc.jerseyColor,
            hc.totalScore.toFixed(2)
        ];
    }).filter(Boolean);
    
    await updateGoogleSheet(sheetName, [headers, ...rows]);
}

async function updateGoogleSheet(sheetName, values) {
    try {
        console.log(`Updating sheet: ${sheetName}`);
        
        // Sanitize sheet name (remove special characters that might cause issues)
        const sanitizedSheetName = sheetName.replace(/[:\[\]\*\?\/\\]/g, '-');
        
        if (googleSheetsConfig.method === 'webapp') {
            // Use Web App URL with POST request to avoid URL length limits
            const payload = {
                sheetName: sanitizedSheetName,
                values: values
            };
            
            const response = await fetch(googleSheetsConfig.webAppUrl, {
                method: 'POST',
                mode: 'no-cors',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload)
            });
            
            // With no-cors mode, we can't read the response, but that's okay
            console.log(`Successfully sent ${sheetName} to Web App`);
            return { success: true };
        } else {
            // Use OAuth method
            if (!oauthToken) {
                throw new Error('Not authenticated. Please sign in with Google.');
            }
            
            // Clear the sheet first (optional - if sheet doesn't exist, this will fail but we'll continue)
            const clearUrl = `https://sheets.googleapis.com/v4/spreadsheets/${googleSheetsConfig.spreadsheetId}/values/'${sanitizedSheetName}'!A1:Z1000:clear`;
            
            try {
                await fetch(clearUrl, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${oauthToken}`,
                        'Content-Type': 'application/json'
                    }
                });
            } catch (clearError) {
                console.log('Clear sheet failed (sheet may not exist yet):', clearError);
            }
            
            // Update with new data
            const range = `'${sanitizedSheetName}'!A1`;
            const url = `https://sheets.googleapis.com/v4/spreadsheets/${googleSheetsConfig.spreadsheetId}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;
            
            console.log('Sending data to:', url);
            
            const response = await fetch(url, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${oauthToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ values })
            });
            
            if (!response.ok) {
                const errorText = await response.text();
                console.error('Google Sheets API Error:', errorText);
                let errorObj;
                try {
                    errorObj = JSON.parse(errorText);
                } catch (e) {
                    throw new Error(`HTTP ${response.status}: ${errorText}`);
                }
                
                // Handle auth expiration
                if (response.status === 401) {
                    oauthToken = null;
                    localStorage.removeItem('googleOAuthToken');
                    updateAuthUI();
                    throw new Error('Authentication expired. Please sign in again.');
                }
                
                throw new Error(errorObj.error?.message || `HTTP ${response.status}: ${errorText}`);
            }
            
            const result = await response.json();
            console.log(`Successfully updated ${sheetName}:`, result);
            return result;
        }
    } catch (error) {
        console.error(`Error updating sheet ${sheetName}:`, error);
        throw error;
    }
}

// Update all views
function updateAllViews() {
    renderCompetitors();
    renderHeats();
    renderRaces();
    renderMultiEvents();
    renderBrackets();
    updateLiveView();
    updateResults();
}

// Data persistence
function saveToLocalStorage() {
    localStorage.setItem('durstyLiveResultsData', JSON.stringify(appData));
}

function loadFromLocalStorage() {
    const saved = localStorage.getItem('durstyLiveResultsData');
    if (saved) {
        try {
            appData = JSON.parse(saved);
            
            // Ensure divisions array exists (backward compatibility)
            if (!appData.event.divisions) {
                appData.event.divisions = [];
            }
            
            // Ensure competitors have division field (backward compatibility)
            appData.competitors = appData.competitors.map(comp => ({
                ...comp,
                division: comp.division || '',
                location: comp.location || '',
                age: comp.age || ''
            }));
            
            // Ensure races have divisions array (backward compatibility)
            appData.races = appData.races.map(race => ({
                ...race,
                divisions: race.divisions || []
            }));
            
            // Ensure multi-events have divisions array (backward compatibility)
            appData.multiEvents = appData.multiEvents.map(me => ({
                ...me,
                divisions: me.divisions || []
            }));
            
            // Ensure brackets array exists (backward compatibility)
            if (!appData.brackets) {
                appData.brackets = [];
            }
            
            // Ensure beachFlags array exists (backward compatibility)
            if (!appData.beachFlags) {
                appData.beachFlags = [];
            }
            
            // Restore form values
            document.getElementById('eventName').value = appData.event.name || '';
            document.getElementById('eventLocation').value = appData.event.location || '';
            document.getElementById('eventDate').value = appData.event.date || '';

            // Restart any live heat timers
            appData.heats.forEach(heat => {
                if (heat.status === 'live') {
                    startTimer(heat.id);
                }
            });
        } catch (e) {
            console.error('Error loading data:', e);
        }
    }
}

// Clear All Data
function clearAllData() {
    if (!confirm('Are you sure you want to clear all data and start a new event? This cannot be undone.')) {
        return;
    }
    
    appData = {
        event: {
            name: '',
            location: '',
            date: '',
            divisions: [] // Clear divisions
        },
        competitors: [],
        heats: [],
        scores: [],
        races: [],
        multiEvents: [],
        brackets: [],
        beachFlags: []
    };
    
    manualRaceOrders = {};
    
    saveToLocalStorage();
    
    // Reset all form inputs
    document.getElementById('eventName').value = '';
    document.getElementById('eventLocation').value = '';
    document.getElementById('eventDate').value = '';
    
    // Clear and update divisions UI
    renderDivisions();
    updateCompetitorDivisionDropdown();
    
    // Update all views
    updateAllViews();
    switchTab('setup');
    
    alert('All data cleared. Ready to create a new event!');
}

// Save/Load Menu Toggles
function toggleSaveMenu(e) {
    e.stopPropagation();
    const menu = document.getElementById('saveMenu');
    const loadMenu = document.getElementById('loadMenu');
    loadMenu.classList.remove('show');
    menu.classList.toggle('show');
}

function toggleLoadMenu(e) {
    e.stopPropagation();
    const menu = document.getElementById('loadMenu');
    const saveMenu = document.getElementById('saveMenu');
    saveMenu.classList.remove('show');
    menu.classList.toggle('show');
}

// Save Functions
function saveFullEvent() {
    document.getElementById('saveMenu').classList.remove('show');
    const dataStr = JSON.stringify(appData, null, 2);
    downloadFile(dataStr, `event-${appData.event.name || 'untitled'}-${Date.now()}.json`);
}

function saveTemplate() {
    document.getElementById('saveMenu').classList.remove('show');
    const template = {
        event: appData.event,
        competitors: appData.competitors
    };
    const dataStr = JSON.stringify(template, null, 2);
    downloadFile(dataStr, `template-${appData.event.name || 'untitled'}-${Date.now()}.json`);
}

function saveResults() {
    document.getElementById('saveMenu').classList.remove('show');
    const results = {
        event: appData.event,
        heats: appData.heats,
        scores: appData.scores,
        races: appData.races,
        savedAt: new Date().toISOString()
    };
    const dataStr = JSON.stringify(results, null, 2);
    downloadFile(dataStr, `results-${appData.event.name || 'untitled'}-${Date.now()}.json`);
}

function downloadFile(content, filename) {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

// Load Functions
function loadFullEvent(event) {
    document.getElementById('loadMenu').classList.remove('show');
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const loaded = JSON.parse(e.target.result);
            if (confirm('This will replace all current data. Continue?')) {
                Object.keys(activeTimers).forEach(stopTimer);
                appData = loaded;
                saveToLocalStorage();
                restoreFormValues();
                updateAllViews();
                switchTab('setup');
                alert('Full event loaded successfully!');
            }
        } catch (error) {
            alert('Error loading file: ' + error.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function loadTemplate(event) {
    document.getElementById('loadMenu').classList.remove('show');
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const template = JSON.parse(e.target.result);
            if (confirm('Load competitors and event info? Current data will be replaced.')) {
                appData.event = template.event || appData.event;
                appData.competitors = template.competitors || [];
                appData.heats = [];
                appData.scores = [];
                appData.races = [];
                saveToLocalStorage();
                restoreFormValues();
                updateAllViews();
                switchTab('setup');
                alert('Template loaded! Ready to start scoring.');
            }
        } catch (error) {
            alert('Error loading template: ' + error.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function loadResults(event) {
    document.getElementById('loadMenu').classList.remove('show');
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const results = JSON.parse(e.target.result);
            if (confirm('Load results into current event?')) {
                appData.heats = results.heats || [];
                appData.scores = results.scores || [];
                appData.races = results.races || [];
                saveToLocalStorage();
                updateAllViews();
                alert('Results loaded successfully!');
            }
        } catch (error) {
            alert('Error loading results: ' + error.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function restoreFormValues() {
    document.getElementById('eventName').value = appData.event.name || '';
    document.getElementById('eventLocation').value = appData.event.location || '';
    document.getElementById('eventDate').value = appData.event.date || '';
    document.getElementById('heatDuration').value = appData.event.heatDuration || 20;
}

function exportData() {
    const dataStr = JSON.stringify(appData, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    
    const link = document.createElement('a');
    link.href = url;
    link.download = `dursty-liveresults-${appData.event.name || 'export'}-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    
    URL.revokeObjectURL(url);
}

function importData(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const imported = JSON.parse(e.target.result);
            
            if (confirm('This will replace all current data. Continue?')) {
                // Stop all timers
                Object.keys(activeTimers).forEach(stopTimer);
                
                appData = imported;
                saveToLocalStorage();
                
                // Restore form values
                document.getElementById('eventName').value = appData.event.name || '';
                document.getElementById('eventLocation').value = appData.event.location || '';
                document.getElementById('eventDate').value = appData.event.date || '';
                document.getElementById('heatDuration').value = appData.event.heatDuration || 20;
                
                updateAllViews();
                alert('Data imported successfully!');
            }
        } catch (error) {
            alert('Error importing data: ' + error.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

// Export to PDF
function exportResultsToPDF() {
    document.getElementById('saveMenu').classList.remove('show');
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    // Title
    doc.setFontSize(20);
    doc.text('Dursty LiveResults', 105, 15, { align: 'center' });
    
    doc.setFontSize(12);
    doc.text(appData.event.name || 'Event Results', 105, 25, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`${appData.event.location || ''} - ${appData.event.date || ''}`, 105, 32, { align: 'center' });
    
    let yPos = 45;
    
    // Race Results
    if (appData.races && appData.races.length > 0) {
        appData.races.forEach(race => {
            if (race.results.length === 0) return;
            
            doc.setFontSize(14);
            doc.text(race.name, 14, yPos);
            yPos += 5;
            
            const raceData = race.results.map((result, index) => {
                const competitor = appData.competitors.find(c => c.id === result.competitorId);
                if (!competitor) return null;
                const points = Math.max(0, 10 - index);
                return [
                    (index + 1).toString(),
                    competitor.bib,
                    `${competitor.firstName} ${competitor.lastName}`,
                    `${points} pts`
                ];
            }).filter(Boolean);
            
            doc.autoTable({
                startY: yPos,
                head: [['Place', 'Bib', 'Competitor', 'Points']],
                body: raceData,
                theme: 'striped',
                headStyles: { fillColor: [102, 126, 234] },
                margin: { left: 14, right: 14 }
            });
            
            yPos = doc.lastAutoTable.finalY + 10;
            
            if (yPos > 250) {
                doc.addPage();
                yPos = 20;
            }
        });
    }
    
    // Heat Results
    if (appData.heats && appData.heats.length > 0) {
        appData.heats.forEach(heat => {
            const sorted = [...heat.competitors].sort((a, b) => b.totalScore - a.totalScore);
            
            doc.setFontSize(14);
            doc.text(`Heat ${heat.heatNumber}`, 14, yPos);
            yPos += 5;
            
            const heatData = sorted.map((hc, index) => {
                const competitor = appData.competitors.find(c => c.id === hc.competitorId);
                if (!competitor) return null;
                return [
                    (index + 1).toString(),
                    competitor.bib,
                    `${competitor.firstName} ${competitor.lastName}`,
                    hc.jerseyColor,
                    hc.totalScore.toFixed(2)
                ];
            }).filter(Boolean);
            
            doc.autoTable({
                startY: yPos,
                head: [['Rank', 'Bib', 'Competitor', 'Jersey', 'Score']],
                body: heatData,
                theme: 'striped',
                headStyles: { fillColor: [102, 126, 234] },
                margin: { left: 14, right: 14 }
            });
            
            yPos = doc.lastAutoTable.finalY + 10;
            
            if (yPos > 250) {
                doc.addPage();
                yPos = 20;
            }
        });
    }
    
    // Multi-Event Results
    if (appData.multiEvents && appData.multiEvents.length > 0) {
        appData.multiEvents.forEach(multiEvent => {
            const standings = calculateMultiEventStandings(multiEvent);
            if (standings.length === 0) return;
            
            if (yPos > 250) {
                doc.addPage();
                yPos = 20;
            }
            
            doc.setFontSize(14);
            doc.text(multiEvent.name, 14, yPos);
            yPos += 5;
            
            const multiEventData = standings.map((entry, index) => [
                (index + 1).toString(),
                entry.competitor.bib,
                `${entry.competitor.firstName} ${entry.competitor.lastName}`,
                `${entry.totalPoints} pts`
            ]);
            
            doc.autoTable({
                startY: yPos,
                head: [['Rank', 'Bib', 'Competitor', 'Total Points']],
                body: multiEventData,
                theme: 'striped',
                headStyles: { fillColor: [102, 126, 234] },
                margin: { left: 14, right: 14 }
            });
            
            yPos = doc.lastAutoTable.finalY + 10;
        });
    }
    
    const filename = `results-${appData.event.name || 'event'}-${new Date().toISOString().split('T')[0]}.pdf`;
    doc.save(filename);
}

// Export to Excel
function exportResultsToExcel() {
    document.getElementById('saveMenu').classList.remove('show');
    
    const wb = XLSX.utils.book_new();
    
    // Event Info Sheet
    const eventInfo = [
        ['Event Name', appData.event.name || ''],
        ['Location', appData.event.location || ''],
        ['Date', appData.event.date || ''],
        ['Scoring Format', appData.event.scoringFormat || ''],
        []
    ];
    const wsEvent = XLSX.utils.aoa_to_sheet(eventInfo);
    XLSX.utils.book_append_sheet(wb, wsEvent, 'Event Info');
    
    // Competitors Sheet
    if (appData.competitors && appData.competitors.length > 0) {
        const competitorData = [
            ['Bib', 'First Name', 'Last Name']
        ];
        appData.competitors.forEach(comp => {
            competitorData.push([comp.bib, comp.firstName, comp.lastName]);
        });
        const wsCompetitors = XLSX.utils.aoa_to_sheet(competitorData);
        XLSX.utils.book_append_sheet(wb, wsCompetitors, 'Competitors');
    }
    
    // Race Results Sheets
    if (appData.races && appData.races.length > 0) {
        appData.races.forEach((race, idx) => {
            if (race.results.length === 0) return;
            
            const raceData = [
                [race.name],
                [],
                ['Place', 'Bib', 'First Name', 'Last Name', 'Points']
            ];
            
            race.results.forEach((result, index) => {
                const competitor = appData.competitors.find(c => c.id === result.competitorId);
                if (!competitor) return;
                const points = Math.max(0, 10 - index);
                raceData.push([
                    index + 1,
                    competitor.bib,
                    competitor.firstName,
                    competitor.lastName,
                    points
                ]);
            });
            
            const ws = XLSX.utils.aoa_to_sheet(raceData);
            
            // Style the header
            ws['!cols'] = [
                { wch: 8 },
                { wch: 8 },
                { wch: 15 },
                { wch: 15 },
                { wch: 10 }
            ];
            
            const sheetName = race.name.substring(0, 31); // Excel sheet name limit
            XLSX.utils.book_append_sheet(wb, ws, sheetName);
        });
    }
    
    // Heat Results Sheets
    if (appData.heats && appData.heats.length > 0) {
        appData.heats.forEach(heat => {
            const sorted = [...heat.competitors].sort((a, b) => b.totalScore - a.totalScore);
            
            const heatData = [
                [`Heat ${heat.heatNumber}`],
                [],
                ['Rank', 'Bib', 'First Name', 'Last Name', 'Jersey', 'Score']
            ];
            
            sorted.forEach((hc, index) => {
                const competitor = appData.competitors.find(c => c.id === hc.competitorId);
                if (!competitor) return;
                heatData.push([
                    index + 1,
                    competitor.bib,
                    competitor.firstName,
                    competitor.lastName,
                    hc.jerseyColor,
                    hc.totalScore.toFixed(2)
                ]);
            });
            
            const ws = XLSX.utils.aoa_to_sheet(heatData);
            ws['!cols'] = [
                { wch: 8 },
                { wch: 8 },
                { wch: 15 },
                { wch: 15 },
                { wch: 10 },
                { wch: 10 }
            ];
            
            XLSX.utils.book_append_sheet(wb, ws, `Heat ${heat.heatNumber}`);
        });
    }
    
    // Multi-Event Sheets
    if (appData.multiEvents && appData.multiEvents.length > 0) {
        appData.multiEvents.forEach(multiEvent => {
            const standings = calculateMultiEventStandings(multiEvent);
            if (standings.length === 0) return;
            
            const multiEventData = [
                [multiEvent.name],
                [],
                ['Rank', 'Bib', 'First Name', 'Last Name', 'Total Points', 'Breakdown']
            ];
            
            standings.forEach((entry, index) => {
                const breakdown = entry.breakdown.map(b => `${b.raceName}: ${b.points}pts`).join(' | ');
                multiEventData.push([
                    index + 1,
                    entry.competitor.bib,
                    entry.competitor.firstName,
                    entry.competitor.lastName,
                    entry.totalPoints,
                    breakdown
                ]);
            });
            
            const ws = XLSX.utils.aoa_to_sheet(multiEventData);
            ws['!cols'] = [
                { wch: 8 },
                { wch: 8 },
                { wch: 15 },
                { wch: 15 },
                { wch: 12 },
                { wch: 50 }
            ];
            
            const sheetName = multiEvent.name.substring(0, 31);
            XLSX.utils.book_append_sheet(wb, ws, sheetName);
        });
    }
    
    const filename = `results-${appData.event.name || 'event'}-${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, filename);
}

// ===== BRACKET MANAGEMENT =====

function showCreateBracketForm() {
    document.getElementById('createBracketForm').style.display = 'block';
    renderBracketDivisionFilters();
    renderBracketCompetitorsList();
}

function hideCreateBracketForm() {
    document.getElementById('createBracketForm').style.display = 'none';
    document.getElementById('bracketName').value = '';
    document.getElementById('bracketType').value = 'single-elimination';
    document.getElementById('bracketSize').value = '8';
}

function renderBracketDivisionFilters() {
    const container = document.getElementById('bracketDivisionFilters');
    if (appData.event.divisions.length === 0) {
        container.innerHTML = '<p style="color: #6c757d;">No divisions created. All competitors will be included.</p>';
        renderBracketCompetitorsList(); // Update competitor list when divisions change
        return;
    }
    
    container.innerHTML = '<label>Select Divisions (filters competitors below):</label>';
    appData.event.divisions.forEach(div => {
        const checkbox = document.createElement('div');
        checkbox.style.marginBottom = '8px';
        checkbox.innerHTML = `
            <label style="display: flex; align-items: center; cursor: pointer;">
                <input type="checkbox" value="${div}" class="bracket-division-filter" style="margin-right: 8px;" checked onchange="renderBracketCompetitorsList()">
                <span>${div}</span>
            </label>
        `;
        container.appendChild(checkbox);
    });
}

function renderBracketCompetitorsList() {
    const container = document.getElementById('bracketCompetitorsList');
    
    if (appData.competitors.length === 0) {
        container.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No competitors available. Add competitors in the Setup tab first.</p>';
        return;
    }
    
    // Get selected divisions
    const selectedDivisions = Array.from(document.querySelectorAll('.bracket-division-filter:checked'))
        .map(cb => cb.value);
    
    // Filter competitors by selected divisions
    let filteredCompetitors = appData.competitors;
    if (selectedDivisions.length > 0 && appData.event.divisions.length > 0) {
        filteredCompetitors = appData.competitors.filter(c => selectedDivisions.includes(c.division));
    }
    
    if (filteredCompetitors.length === 0) {
        container.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No competitors in selected divisions.</p>';
        return;
    }
    
    container.innerHTML = '';
    
    // Group competitors by division
    const competitorsByDivision = {};
    filteredCompetitors.forEach(comp => {
        const division = comp.division || 'No Division';
        if (!competitorsByDivision[division]) {
            competitorsByDivision[division] = [];
        }
        competitorsByDivision[division].push(comp);
    });
    
    // Render each division group
    Object.keys(competitorsByDivision).sort().forEach(division => {
        // Division header
        const divHeader = document.createElement('div');
        divHeader.style.cssText = 'grid-column: 1 / -1; font-weight: bold; color: #667eea; padding: 10px 0 5px 0; border-bottom: 2px solid #667eea; margin-top: 15px;';
        divHeader.textContent = division;
        container.appendChild(divHeader);
        
        // Competitors in this division
        competitorsByDivision[division].forEach(comp => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'competitor-select-btn';
            btn.dataset.competitorId = comp.id;
            btn.innerHTML = `<strong>#${comp.bib}</strong> ${comp.firstName} ${comp.lastName}`;
            btn.onclick = function() {
                this.classList.toggle('selected');
            };
            container.appendChild(btn);
        });
    });
}

function saveBracket() {
    const name = document.getElementById('bracketName').value.trim();
    const type = document.getElementById('bracketType').value;
    const size = parseInt(document.getElementById('bracketSize').value);
    
    if (!name) {
        alert('Please enter a bracket name');
        return;
    }
    
    // Get selected competitors
    const selectedCompetitorIds = Array.from(document.querySelectorAll('#bracketCompetitorsList .competitor-select-btn.selected'))
        .map(btn => btn.dataset.competitorId);
    
    if (selectedCompetitorIds.length === 0) {
        alert('Please select at least one competitor');
        return;
    }
    
    const eligibleCompetitors = appData.competitors.filter(c => selectedCompetitorIds.includes(c.id));
    
    // Check if play-in round is needed
    if (eligibleCompetitors.length > size) {
        const playInMatches = eligibleCompetitors.length - size;
        const playInCompetitors = playInMatches * 2;
        const confirmed = confirm(
            `⚠️ You have ${eligibleCompetitors.length} competitors for a ${size}-person bracket.\n\n` +
            `This will create ${playInMatches} PLAY-IN match(es) with ${playInCompetitors} competitors.\n\n` +
            `Play-in matches:\n` +
            `• Will be scored in the app\n` +
            `• Winners advance to main bracket\n` +
            `• NOT published to Google Sheets (won't affect vMix)\n` +
            `• NOT shown in Results tab\n\n` +
            `Continue?`
        );
        if (!confirmed) return;
    }
    
    // Get selected divisions for naming
    const selectedDivisions = Array.from(document.querySelectorAll('.bracket-division-filter:checked'))
        .map(cb => cb.value);
    
    // If multiple divisions selected, create separate brackets per division
    if (selectedDivisions.length > 1) {
        let bracketsCreated = 0;
        
        selectedDivisions.forEach(divisionName => {
            const divisionCompetitors = eligibleCompetitors.filter(c => c.division === divisionName);
            
            if (divisionCompetitors.length === 0) {
                return; // Skip this division if no competitors selected
            }
            
            // Sort by bib number (lower bibs get priority, higher bibs go to play-in)
            const sortedCompetitors = divisionCompetitors.sort((a, b) => {
                const bibA = parseInt(a.bib) || 999999;
                const bibB = parseInt(b.bib) || 999999;
                return bibA - bibB;
            });
            
            // Create bracket structure for this division
            const bracket = {
                id: Date.now() + bracketsCreated,
                name: `${name} - ${divisionName}`,
                type: type,
                size: size,
                division: divisionName,
                matches: generateBracketMatches(type, size, sortedCompetitors),
                createdAt: new Date().toISOString()
            };
            
            appData.brackets.push(bracket);
            bracketsCreated++;
        });
        
        if (bracketsCreated === 0) {
            alert('No competitors selected for the chosen divisions');
            return;
        }
        
        saveToLocalStorage();
        hideCreateBracketForm();
        renderBrackets();
        alert(`✅ ${bracketsCreated} bracket(s) created!`);
    } else {
        // Single bracket with selected competitors
        // Sort by bib number (lower bibs get priority, higher bibs go to play-in)
        const sortedCompetitors = eligibleCompetitors.sort((a, b) => {
            const bibA = parseInt(a.bib) || 999999;
            const bibB = parseInt(b.bib) || 999999;
            return bibA - bibB;
        });
        
        const bracket = {
            id: Date.now(),
            name: selectedDivisions.length === 1 ? `${name} - ${selectedDivisions[0]}` : name,
            type: type,
            size: size,
            division: selectedDivisions.length === 1 ? selectedDivisions[0] : 'Mixed',
            matches: generateBracketMatches(type, size, sortedCompetitors),
            createdAt: new Date().toISOString()
        };
        
        appData.brackets.push(bracket);
        saveToLocalStorage();
        hideCreateBracketForm();
        renderBrackets();
        alert('✅ Bracket created!');
    }
}

function generateBracketMatches(type, size, competitors) {
    const matches = [];
    
    if (type === 'single-elimination') {
        const numCompetitors = competitors.length;
        const rounds = Math.log2(size);
        let matchId = 1;
        
        // Calculate if we need play-in matches
        const needsPlayIn = numCompetitors > size;
        const playInCount = needsPlayIn ? (numCompetitors - size) * 2 : 0; // competitors in play-in
        const playInMatches = needsPlayIn ? numCompetitors - size : 0; // number of play-in matches
        
        // Create play-in round (Round 0) if needed
        if (needsPlayIn) {
            for (let i = 0; i < playInMatches; i++) {
                matches.push({
                    id: matchId++,
                    round: 0,
                    roundName: 'Play-in',
                    match: i + 1,
                    competitor1: null,
                    competitor2: null,
                    winner: null,
                    score1: '',
                    score2: '',
                    isPlayIn: true // Flag for filtering during publish
                });
            }
        }
        
        // Generate main bracket rounds
        for (let round = 1; round <= rounds; round++) {
            const matchesInRound = size / Math.pow(2, round);
            for (let i = 0; i < matchesInRound; i++) {
                matches.push({
                    id: matchId++,
                    round: round,
                    roundName: round === rounds ? 'Final' : round === rounds - 1 ? 'Semi-Final' : `Round ${round}`,
                    match: i + 1,
                    competitor1: null,
                    competitor2: null,
                    winner: null,
                    score1: '',
                    score2: '',
                    isPlayIn: false
                });
            }
        }
        
        // Seed competitors
        if (needsPlayIn) {
            // Direct entry competitors (first competitors based on bib order)
            const directEntryCount = size - playInMatches; // e.g., 16 - 4 = 12 direct entries
            const directEntryCompetitors = competitors.slice(0, directEntryCount);
            
            // Play-in competitors (remaining competitors with higher bib numbers)
            const playInCompetitors = competitors.slice(directEntryCount);
            
            // Seed play-in round with higher bib numbers
            const playInRoundMatches = matches.filter(m => m.round === 0);
            playInCompetitors.forEach((comp, i) => {
                const matchIndex = Math.floor(i / 2);
                if (playInRoundMatches[matchIndex]) {
                    if (i % 2 === 0) {
                        playInRoundMatches[matchIndex].competitor1 = comp.id;
                    } else {
                        playInRoundMatches[matchIndex].competitor2 = comp.id;
                    }
                }
            });
            
            // Seed direct entry competitors into Round 1
            // First fill all spots, then play-in winners will replace the first ones
            const firstRoundMatches = matches.filter(m => m.round === 1);
            directEntryCompetitors.forEach((comp, i) => {
                const matchIndex = Math.floor(i / 2);
                if (firstRoundMatches[matchIndex]) {
                    if (i % 2 === 0) {
                        firstRoundMatches[matchIndex].competitor1 = comp.id;
                    } else {
                        firstRoundMatches[matchIndex].competitor2 = comp.id;
                    }
                }
            });
        } else {
            // Normal seeding for power-of-2 brackets
            const firstRoundMatches = matches.filter(m => m.round === 1);
            competitors.slice(0, size).forEach((comp, index) => {
                const matchIndex = Math.floor(index / 2);
                if (firstRoundMatches[matchIndex]) {
                    if (index % 2 === 0) {
                        firstRoundMatches[matchIndex].competitor1 = comp.id;
                    } else {
                        firstRoundMatches[matchIndex].competitor2 = comp.id;
                    }
                }
            });
        }
    }
    
    return matches;
}

function renderBrackets() {
    const container = document.getElementById('bracketsList');
    
    if (appData.brackets.length === 0) {
        container.innerHTML = '<p style="color: #6c757d; text-align: center;">No brackets created yet. Click "+ Create New Bracket" to start.</p>';
        return;
    }
    
    container.innerHTML = '';
    
    appData.brackets.forEach(bracket => {
        const bracketCard = document.createElement('div');
        bracketCard.className = 'card';
        bracketCard.style.marginBottom = '20px';
        
        const html = `
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 15px;">
                <div>
                    <h3 style="margin: 0 0 8px 0;">${bracket.name}</h3>
                    <p style="margin: 0; color: #6c757d; font-size: 0.9rem;">
                        ${bracket.type.replace('-', ' ').toUpperCase()} • ${bracket.size} competitors
                        ${bracket.division ? ` • Division: ${bracket.division}` : ''}
                    </p>
                </div>
                <div style="display: flex; gap: 8px;">
                    <button class="btn btn-secondary btn-sm" onclick="viewBracket(${bracket.id})">View Bracket</button>
                    <button class="btn btn-secondary btn-sm" onclick="editBracket(${bracket.id})">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteBracket(${bracket.id})">Delete</button>
                </div>
            </div>
            <div id="bracket-view-${bracket.id}" style="display: none;">
                ${renderBracketView(bracket)}
            </div>
        `;
        
        bracketCard.innerHTML = html;
        container.appendChild(bracketCard);
    });
}

function renderBracketView(bracket) {
    if (bracket.type === 'single-elimination') {
        return renderSingleEliminationBracket(bracket);
    }
    return '<p>Bracket view coming soon</p>';
}

function renderSingleEliminationBracket(bracket) {
    const rounds = {};
    bracket.matches.forEach(match => {
        if (!rounds[match.round]) rounds[match.round] = [];
        rounds[match.round].push(match);
    });
    
    const hasPlayIn = bracket.matches.some(m => m.round === 0);
    
    let html = '<div style="display: flex; gap: 30px; overflow-x: auto; padding: 20px 0;">';
    
    Object.keys(rounds).sort((a, b) => parseInt(a) - parseInt(b)).forEach(round => {
        const isPlayIn = parseInt(round) === 0;
        html += `<div style="min-width: 200px;">`;
        html += `<h4 style="margin-bottom: 15px; ${isPlayIn ? 'color: #ff9800;' : ''}">${rounds[round][0].roundName}${isPlayIn ? ' ⚠️' : ''}</h4>`;
        
        if (isPlayIn) {
            html += `<p style="font-size: 0.85rem; color: #666; margin-bottom: 10px; font-style: italic;">Not published to results</p>`;
        }
        
        rounds[round].forEach(match => {
            const comp1 = match.competitor1 ? appData.competitors.find(c => c.id === match.competitor1) : null;
            const comp2 = match.competitor2 ? appData.competitors.find(c => c.id === match.competitor2) : null;
            
            html += `
                <div style="border: 1px solid ${isPlayIn ? '#ff9800' : '#ddd'}; border-radius: 4px; margin-bottom: 15px; background: white;">
                    <div style="padding: 8px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center; ${match.winner === match.competitor1 ? 'background: #d4edda;' : ''}">
                        <span>${comp1 ? `${comp1.firstName} ${comp1.lastName}` : 'TBD'}</span>
                        <input type="text" value="${match.score1 || ''}" 
                               onchange="updateMatchScore(${bracket.id}, ${match.id}, 1, this.value)"
                               style="width: 40px; text-align: center; border: 1px solid #ccc; border-radius: 3px; padding: 2px;">
                    </div>
                    <div style="padding: 8px; display: flex; justify-content: space-between; align-items: center; ${match.winner === match.competitor2 ? 'background: #d4edda;' : ''}">
                        <span>${comp2 ? `${comp2.firstName} ${comp2.lastName}` : 'TBD'}</span>
                        <input type="text" value="${match.score2 || ''}"
                               onchange="updateMatchScore(${bracket.id}, ${match.id}, 2, this.value)"
                               style="width: 40px; text-align: center; border: 1px solid #ccc; border-radius: 3px; padding: 2px;">
                    </div>
                </div>
            `;
        });
        
        html += '</div>';
    });
    
    html += '</div>';
    return html;
}

function viewBracket(bracketId) {
    const view = document.getElementById(`bracket-view-${bracketId}`);
    if (view.style.display === 'none') {
        view.style.display = 'block';
    } else {
        view.style.display = 'none';
    }
}

function updateMatchScore(bracketId, matchId, competitor, score) {
    const bracket = appData.brackets.find(b => b.id === bracketId);
    if (!bracket) return;
    
    const match = bracket.matches.find(m => m.id === matchId);
    if (!match) return;
    
    if (competitor === 1) {
        match.score1 = score;
    } else {
        match.score2 = score;
    }
    
    // Determine winner if both scores are entered
    if (match.score1 && match.score2) {
        const score1Num = parseFloat(match.score1);
        const score2Num = parseFloat(match.score2);
        
        if (!isNaN(score1Num) && !isNaN(score2Num)) {
            match.winner = score1Num > score2Num ? match.competitor1 : match.competitor2;
            
            // Advance winner to next round
            advanceWinner(bracket, match);
        }
    }
    
    saveToLocalStorage();
    // Only update the specific bracket view instead of re-rendering everything
    const viewElement = document.getElementById(`bracket-view-${bracketId}`);
    if (viewElement && viewElement.style.display !== 'none') {
        viewElement.innerHTML = renderBracketView(bracket);
    }
}

function advanceWinner(bracket, match) {
    if (!match.winner) return;
    
    const nextRound = match.round + 1;
    
    // Special handling for play-in round (Round 0)
    if (match.round === 0) {
        // Find first empty slot in Round 1
        const round1Matches = bracket.matches.filter(m => m.round === 1);
        for (let r1Match of round1Matches) {
            if (!r1Match.competitor1) {
                r1Match.competitor1 = match.winner;
                return;
            } else if (!r1Match.competitor2) {
                r1Match.competitor2 = match.winner;
                return;
            }
        }
    } else {
        // Standard bracket advancement for Round 1+
        const nextMatchIndex = Math.floor((match.match - 1) / 2);
        const nextMatch = bracket.matches.find(m => m.round === nextRound && m.match === nextMatchIndex + 1);
        
        if (nextMatch) {
            // Determine which position the winner should advance to
            const isFirstInPair = (match.match - 1) % 2 === 0;
            
            if (isFirstInPair) {
                nextMatch.competitor1 = match.winner;
            } else {
                nextMatch.competitor2 = match.winner;
            }
        }
    }
}

function deleteBracket(bracketId) {
    if (!confirm('Delete this bracket? This cannot be undone.')) return;
    
    appData.brackets = appData.brackets.filter(b => b.id !== bracketId);
    saveToLocalStorage();
    renderBrackets();
    updateResults();
}

function editBracket(bracketId) {
    const bracket = appData.brackets.find(b => b.id == bracketId);
    if (!bracket) return;
    
    const newName = prompt('Edit Bracket Name:', bracket.name);
    if (newName && newName.trim()) {
        bracket.name = newName.trim();
        renderBrackets();
        updateResults();
        saveToLocalStorage();
    }
}

// ===== BEACH FLAGS MANAGEMENT =====

function showCreateBeachFlagsForm() {
    document.getElementById('createBeachFlagsForm').style.display = 'block';
    renderBeachFlagsDivisionFilters();
    renderBeachFlagsCompetitorsList();
}

function hideCreateBeachFlagsForm() {
    document.getElementById('createBeachFlagsForm').style.display = 'none';
    document.getElementById('beachFlagsName').value = '';
}

function renderBeachFlagsDivisionFilters() {
    const container = document.getElementById('beachFlagsDivisionFilters');
    if (appData.event.divisions.length === 0) {
        container.innerHTML = '<p style="color: #6c757d;">No divisions created. All competitors will be included.</p>';
        renderBeachFlagsCompetitorsList(); // Update competitor list when divisions change
        return;
    }
    
    container.innerHTML = '<label>Select Divisions (filters competitors below):</label>';
    appData.event.divisions.forEach(div => {
        const checkbox = document.createElement('div');
        checkbox.style.marginBottom = '8px';
        checkbox.innerHTML = `
            <label style="display: flex; align-items: center; cursor: pointer;">
                <input type="checkbox" value="${div}" class="beachflags-division-filter" style="margin-right: 8px;" checked onchange="renderBeachFlagsCompetitorsList()">
                <span>${div}</span>
            </label>
        `;
        container.appendChild(checkbox);
    });
}

function renderBeachFlagsCompetitorsList() {
    const container = document.getElementById('beachFlagsCompetitorsList');
    
    if (appData.competitors.length === 0) {
        container.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No competitors available. Add competitors in the Setup tab first.</p>';
        return;
    }
    
    // Get selected divisions
    const selectedDivisions = Array.from(document.querySelectorAll('.beachflags-division-filter:checked'))
        .map(cb => cb.value);
    
    // Filter competitors by selected divisions
    let filteredCompetitors = appData.competitors;
    if (selectedDivisions.length > 0 && appData.event.divisions.length > 0) {
        filteredCompetitors = appData.competitors.filter(c => selectedDivisions.includes(c.division));
    }
    
    if (filteredCompetitors.length === 0) {
        container.innerHTML = '<p style="color: #999; text-align: center; padding: 20px;">No competitors in selected divisions.</p>';
        return;
    }
    
    container.innerHTML = '';
    
    // Group competitors by division
    const competitorsByDivision = {};
    filteredCompetitors.forEach(comp => {
        const division = comp.division || 'No Division';
        if (!competitorsByDivision[division]) {
            competitorsByDivision[division] = [];
        }
        competitorsByDivision[division].push(comp);
    });
    
    // Render each division group
    Object.keys(competitorsByDivision).sort().forEach(division => {
        // Division header
        const divHeader = document.createElement('div');
        divHeader.style.cssText = 'grid-column: 1 / -1; font-weight: bold; color: #667eea; padding: 10px 0 5px 0; border-bottom: 2px solid #667eea; margin-top: 15px;';
        divHeader.textContent = division;
        container.appendChild(divHeader);
        
        // Competitors in this division
        competitorsByDivision[division].forEach(comp => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'competitor-select-btn';
            btn.dataset.competitorId = comp.id;
            btn.innerHTML = `<strong>#${comp.bib}</strong> ${comp.firstName} ${comp.lastName}`;
            btn.onclick = function() {
                this.classList.toggle('selected');
            };
            container.appendChild(btn);
        });
    });
}

function saveBeachFlags() {
    console.log('saveBeachFlags called');
    const name = document.getElementById('beachFlagsName').value.trim();
    
    if (!name) {
        alert('Please enter an event name');
        return;
    }
    
    // Get selected competitors
    const selectedCompetitorIds = Array.from(document.querySelectorAll('#beachFlagsCompetitorsList .competitor-select-btn.selected'))
        .map(btn => btn.dataset.competitorId);
    
    if (selectedCompetitorIds.length === 0) {
        alert('Please select at least one competitor');
        return;
    }
    
    const eligibleCompetitors = appData.competitors.filter(c => selectedCompetitorIds.includes(c.id));
    
    // Get selected divisions for naming
    const selectedDivisions = Array.from(document.querySelectorAll('.beachflags-division-filter:checked'))
        .map(cb => cb.value);
    
    // If multiple divisions selected, create separate events per division
    if (selectedDivisions.length > 1) {
        let eventsCreated = 0;
        
        selectedDivisions.forEach(divisionName => {
            const divisionCompetitors = eligibleCompetitors.filter(c => c.division === divisionName);
            
            if (divisionCompetitors.length === 0) {
                return; // Skip this division if no competitors selected
            }
            
            // Create Beach Flags event structure
            const beachFlagsEvent = {
                id: Date.now() + eventsCreated,
                name: `${name} - ${divisionName}`,
                division: divisionName,
                results: divisionCompetitors.map(c => ({
                    competitorId: c.id,
                    place: null
                })),
                createdAt: new Date().toISOString()
            };
            
            appData.beachFlags.push(beachFlagsEvent);
            eventsCreated++;
        });
        
        if (eventsCreated === 0) {
            alert('No competitors selected for the chosen divisions');
            return;
        }
        
        saveToLocalStorage();
        hideCreateBeachFlagsForm();
        renderBeachFlags();
        alert(`✅ ${eventsCreated} Beach Flags event(s) created!`);
    } else {
        // Single event with selected competitors
        const beachFlagsEvent = {
            id: Date.now(),
            name: selectedDivisions.length === 1 ? `${name} - ${selectedDivisions[0]}` : name,
            division: selectedDivisions.length === 1 ? selectedDivisions[0] : 'Mixed',
            results: eligibleCompetitors.map(c => ({
                competitorId: c.id,
                place: null
            })),
            createdAt: new Date().toISOString()
        };
        
        appData.beachFlags.push(beachFlagsEvent);
        saveToLocalStorage();
        hideCreateBeachFlagsForm();
        renderBeachFlags();
        alert('✅ Beach Flags event created!');
    }
}

function renderBeachFlags() {
    const container = document.getElementById('beachFlagsList');
    
    if (appData.beachFlags.length === 0) {
        container.innerHTML = '<p style="color: #6c757d; text-align: center;">No Beach Flags events created yet. Click "+ Create New Beach Flags" to begin.</p>';
        return;
    }
    
    container.innerHTML = '';
    
    appData.beachFlags.forEach(event => {
        // Skip old format events (with rounds/heats structure)
        if (!event.results) {
            console.warn('Skipping old format Beach Flags event:', event.name);
            return;
        }
        
        const eventCard = document.createElement('div');
        eventCard.className = 'card';
        eventCard.style.marginBottom = '20px';
        
        // Calculate next place to be scored
        const eliminatedCount = event.results.filter(r => r.place !== null).length;
        const nextPlace = event.results.length - eliminatedCount;
        
        let html = `
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 15px;">
                <div>
                    <h3 style="margin: 0 0 8px 0;">${event.name} 
                        ${nextPlace > 0 ? `<span style="color: #667eea; font-size: 0.9rem;">• Scoring Place: ${nextPlace}</span>` : '<span style="color: #28a745; font-size: 0.9rem;">• Complete!</span>'}
                    </h3>
                    <p style="margin: 0; color: #6c757d; font-size: 0.9rem;">
                        ${event.results.length} competitors
                        ${event.division ? ` • Division: ${event.division}` : ''}
                    </p>
                </div>
                <div style="display: flex; gap: 8px;">
                    <button class="btn btn-secondary btn-sm" onclick="editBeachFlags(${event.id})">Edit</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteBeachFlags(${event.id})">Delete</button>
                </div>
            </div>
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin-bottom: 10px;">
        `;
        
        // Keep results in original order (don't sort)
        event.results.forEach((result, idx) => {
            const competitor = appData.competitors.find(c => c.id === result.competitorId);
            if (!competitor) return;
            
            const placed = result.place !== null;
            const bgColor = placed ? '#d4edda' : '#f8f9fa';
            const borderColor = placed ? '#28a745' : '#ddd';
            
            html += `
                <div onclick="tapBeachFlagsCompetitor(${event.id}, ${idx})" 
                     style="border: 2px solid ${borderColor}; border-radius: 8px; padding: 12px; background: ${bgColor}; cursor: pointer; transition: all 0.2s;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
                        <span style="font-size: 1.5rem; font-weight: bold; color: ${placed ? '#28a745' : '#ddd'};">
                            ${result.place !== null ? `🏆 ${result.place}` : '–'}
                        </span>
                        <span style="font-size: 1.2rem; font-weight: bold; color: #495057;">
                            #${competitor.bib}
                        </span>
                    </div>
                    <div style="font-weight: 500; margin-bottom: 3px;">${competitor.firstName} ${competitor.lastName}</div>
                    <div style="font-size: 0.85rem; color: #6c757d;">
                        ${placed ? `Place ${result.place}` : 'Tap to place'}
                    </div>
                </div>
            `;
        });
        
        html += `</div>`;
        
        eventCard.innerHTML = html;
        container.appendChild(eventCard);
    });
}

function tapBeachFlagsCompetitor(eventId, resultIndex) {
    const event = appData.beachFlags.find(e => e.id === eventId);
    if (!event) return;
    
    const result = event.results[resultIndex];
    
    // In Beach Flags: 1st person eliminated gets highest number, last person standing gets 1st place
    // Total competitors = event.results.length
    // If 10 competitors: 1st eliminated = 10th place, last standing = 1st place
    
    // If already placed, remove the place
    if (result.place !== null) {
        const oldPlace = result.place;
        result.place = null;
        
        // Shift down all places lower than the removed one (they were eliminated later)
        event.results.forEach(r => {
            if (r.place !== null && r.place < oldPlace) {
                r.place++;
            }
        });
    } else {
        // Count how many are already eliminated
        const eliminatedCount = event.results.filter(r => r.place !== null).length;
        
        // Assign place: total competitors minus eliminated count
        // Example with 10 total: 1st eliminated = 10, 2nd = 9, ... last = 1
        result.place = event.results.length - eliminatedCount;
    }
    
    saveToLocalStorage();
    renderBeachFlags();
}

function deleteBeachFlags(eventId) {
    if (!confirm('Delete this Beach Flags event? This cannot be undone.')) return;
    
    appData.beachFlags = appData.beachFlags.filter(e => e.id !== eventId);
    saveToLocalStorage();
    renderBeachFlags();
    updateResults();
}

function editBeachFlags(eventId) {
    const event = appData.beachFlags.find(e => e.id == eventId);
    if (!event) return;
    
    const newName = prompt('Edit Beach Flags Event Name:', event.name);
    if (newName && newName.trim()) {
        event.name = newName.trim();
        renderBeachFlags();
        updateResults();
        saveToLocalStorage();
    }
}

