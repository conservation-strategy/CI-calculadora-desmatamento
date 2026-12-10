const fs = require('fs');
const path = require('path');

// The BCB publishes the day's PTAX only after ~13:00 (Brasília) and never on weekends or holidays,
// and GitHub can delay scheduled runs by hours. Asking for a window of recent days and taking the
// latest quotation in it makes the result independent of when the job actually runs.
const LOOKBACK_DAYS = 10;

const formatBcbDate = (date) => date.toLocaleString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo'
}).split('/').join('-');

const apiUrl = () => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - LOOKBACK_DAYS);

    const baseUrl = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata';
    const endpoint = 'CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)';
    const queryParams = new URLSearchParams({
        '@dataInicial': `'${formatBcbDate(start)}'`,
        '@dataFinalCotacao': `'${formatBcbDate(end)}'`,
        '$top': '1',
        '$orderby': 'dataHoraCotacao desc',
        '$format': 'json',
        '$select': 'cotacaoCompra,cotacaoVenda,dataHoraCotacao'
    });

    // URLSearchParams encodes spaces as '+', which the BCB's OData rejects with 400.
    return `${baseUrl}/${endpoint}?${queryParams.toString().replace(/\+/g, '%20')}`;
}


// success.json is only ever replaced by a response that holds a quotation, so a bad run
// leaves the last good value in place for the calculator to fall back on.
async function fetchAndSaveAPIResponse(url, successFile, failureFile) {
    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Unexpected status: ${response.status}`);
        }

        const data = await response.json();
        if (!Array.isArray(data?.value) || data.value.length === 0) {
            throw new Error(`No quotation in the last ${LOOKBACK_DAYS} days`);
        }

        fs.writeFileSync(successFile, JSON.stringify(data, null, 2));
        console.log(`Saved successful response from ${url} to ${successFile}`);
    } catch (error) {
        fs.writeFileSync(failureFile, JSON.stringify({ error: error.message }, null, 2));
        console.error(`Failed to fetch ${url}:`, error.message);
    }
}

async function runFetchAndSave() {
    await fetchAndSaveAPIResponse(
        apiUrl(),
        path.resolve(__dirname, 'success.json'),
        path.resolve(__dirname, 'failure.json'),
    );
}

runFetchAndSave().catch((err) => {
    console.error('Unexpected error:', err);
    process.exit(1);
});
