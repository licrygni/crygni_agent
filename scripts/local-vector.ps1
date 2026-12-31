# Run from the project root with the API Python environment activated.
[CmdletBinding()]
param(
    [ValidateSet("Setup", "Model", "Verify", "Backend", "Probe", "Reranker", "SetupV3", "VerifyV3")]
    [string] $Action = "Probe",
    [switch] $WithRerank,
    [int] $Port = 8000,
    [string] $Python = "python"
)
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$runner = ".local/bge-env/Scripts/python.exe"

function Invoke-ProjectPython {
    & $Python -X utf8 @args
    if ($LASTEXITCODE -ne 0) { throw "Python command failed ($LASTEXITCODE)" }
}

if ($Action -in @("Setup", "SetupV3")) {
    if (-not (Test-Path -LiteralPath $runner)) { Invoke-ProjectPython -m venv .local/bge-env }
    & $runner -m pip install onnxruntime==1.32.0 tokenizers==0.22.2 numpy==2.6.0 fastapi==0.170.8 uvicorn==0.58.0
    if ($LASTEXITCODE -ne 0) { throw "Failed to install the local model runtime" }
    $folder = ".local/bge-small-zh"
    New-Item -Path $folder -ItemType Directory -Force | Out-Null
    $files = @{
        "onnx/model.onnx" = "69A0B846F4F116B5E6AABF9546EA6754D02264F3211A13A1BD69B31B8040749A"
        "tokenizer.json" = "48CEA5D44424912A6FD1EA647BF4FE50B55AB8B1E5879C3275F80E339E8FAE26"
    }
    foreach ($entry in $files.GetEnumerator()) {
        $path = Join-Path $folder (Split-Path -Leaf $entry.Key)
        if (-not (Test-Path -LiteralPath $path)) {
            $uri = "https://modelscope.cn/models/Xenova/bge-small-zh-v1.5/resolve/master/" + $entry.Key
            Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile "$path.part"
            if ((Get-FileHash -LiteralPath "$path.part").Hash -ne $entry.Value) { throw "Unexpected download hash" }
            Move-Item -LiteralPath "$path.part" -Destination $path
        }
        if ((Get-FileHash -LiteralPath $path).Hash -ne $entry.Value) { throw "Unexpected hash for $path" }
    }
    if ($Action -eq "SetupV3") { Invoke-ProjectPython -m test.download_reranker }
    return
}
if ($Action -eq "Reranker") {
    & $runner -m test.local_reranker
    if ($LASTEXITCODE -ne 0) { throw "Reranker failed" }
    return
}
if ($Action -eq "Model") {
    & $runner -m test.local_embedding
    if ($LASTEXITCODE -ne 0) { throw "Model runtime failed" }
    return
}

# Local overrides are scoped to this child process. A remote provider key must never be forwarded.
$env:EMBEDDING_BASE_URL = "http://127.0.0.1:18765/v1"
$env:EMBEDDING_MODEL = "bge-small-zh-v1.5"
$env:EMBEDDING_DIMENSION = "512"
$env:EMBEDDING_REVISION = "1"
$env:EMBEDDING_API_KEY = "local-test"
$env:MILVUS_URL = "http://127.0.0.1:19530"
$env:MILVUS_TOKEN = "local-test"
$env:MILVUS_INDEX = "FLAT"
if ($WithRerank -or $Action -eq "VerifyV3") { $env:LOCAL_RERANK = "true" }
switch ($Action) {
    "VerifyV3" {
        Invoke-ProjectPython -m test.integration_qa --v3-json .local/experiment-v3.json
        Invoke-ProjectPython -m test.v3_report .local/experiment-v3.json .local/v3-results.md
    }
    "Backend" { Invoke-ProjectPython -m uvicorn src.main:app --host 127.0.0.1 --port $Port }
    "Probe" { Invoke-ProjectPython -m test.embedding_probe }
    "Verify" {
        Invoke-ProjectPython -m test.embedding_probe
        Invoke-ProjectPython -m test.milvus_benchmark
        Invoke-ProjectPython -m test.integration_qa --baseline-json .local/m1.json --vector-json .local/vector.json
        Invoke-ProjectPython -m test.compare_retrieval .local/m1.json .local/vector.json .local/comparison.md
    }
}
