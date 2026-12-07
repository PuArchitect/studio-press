<#
.SYNOPSIS
  Studio Press Phase 2 Deterministic Workbench CLI (Zero-Dependency Windows PowerShell 5.1)

.DESCRIPTION
  Provides deterministic static QA, offline single-file HTML packing, headless Chrome/Edge
  vector PDF export, and dual-pack build (interactive.html + reading.pdf) with zero Node.js
  or Python dependencies.

.EXAMPLE
  .\03-workbench\studio-press.ps1 -Command qa -Input 04-specimens\living-specimen.html
  .\03-workbench\studio-press.ps1 -Command pack -Input projects\demo\index.html -Out projects\demo\dist\interactive.html
  .\03-workbench\studio-press.ps1 -Command pdf -Input projects\demo\dist\interactive.html -Out projects\demo\dist\reading.pdf
  .\03-workbench\studio-press.ps1 -Command build -Input projects\demo\index.html -OutDir projects\demo\dist
  .\03-workbench\studio-press.ps1 -Command build -Input projects\demo\index.html -OutDir projects\demo\dist -ForceExport
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateSet("qa", "pack", "pdf", "build", "sync-dist", "new")]
    [string]$Command,

    [Parameter(Mandatory = $false)]
    [Alias("Input", "In", "File")]
    [string]$InputPath,

    [Parameter(Mandatory = $false)]
    [string]$Out,

    [Parameter(Mandatory = $false)]
    [string]$OutDir,

    [Parameter(Mandatory = $false)]
    [ValidateSet("deck", "report", "brief")]
    [string]$Archetype = "report",

    [Parameter(Mandatory = $false)]
    [string]$Name,

    [Parameter(Mandatory = $false)]
    [ValidateSet("mono-grid", "stone-editorial")]
    [string]$Vocab = "mono-grid",

    [Parameter(Mandatory = $false)]
    [switch]$AllowFlags,

    [Parameter(Mandatory = $false)]
    [Alias("Force", "Emergency")]
    [switch]$ForceExport,

    [Parameter(Mandatory = $false)]
    [switch]$Dist,

    [Parameter(Mandatory = $false)]
    [double]$MaxSizeMB = 2.0
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$script:InputArg = $InputPath
$script:Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

try {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
} catch {
    # Ignore non-interactive host encoding errors
}

# ============================================================================
# Helper Utilities
# ============================================================================

function Resolve-AbsPath {
    param([string]$PathValue, [switch]$MustExist)
    if ([string]::IsNullOrWhiteSpace($PathValue)) {
        throw "Path argument cannot be empty."
    }
    if ([System.IO.Path]::IsPathRooted($PathValue)) {
        $full = [System.IO.Path]::GetFullPath($PathValue)
    } else {
        $full = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $PathValue))
    }
    if ($MustExist -and -not (Test-Path -LiteralPath $full)) {
        throw "File not found: $full"
    }
    return $full
}

function Read-Utf8Text {
    param([string]$FilePath)
    return [System.IO.File]::ReadAllText($FilePath, $script:Utf8NoBom)
}

function Write-Utf8Text {
    param([string]$FilePath, [string]$Text)
    $parent = [System.IO.Path]::GetDirectoryName($FilePath)
    if (-not [string]::IsNullOrWhiteSpace($parent) -and -not (Test-Path -LiteralPath $parent)) {
        New-Item -ItemType Directory -Path $parent -Force | Out-Null
    }
    [System.IO.File]::WriteAllText($FilePath, $Text, $script:Utf8NoBom)
}

function Remove-HtmlComments {
    param([string]$Html)
    return [regex]::Replace(
        $Html,
        '<!--[\s\S]*?-->',
        '',
        [System.Text.RegularExpressions.RegexOptions]::Singleline
    )
}

function Remove-StyleAndScriptBlocks {
    param([string]$Html)
    $noStyle = [regex]::Replace(
        $Html,
        '<style\b[^>]*>[\s\S]*?</style>',
        '',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase -bor [System.Text.RegularExpressions.RegexOptions]::Singleline
    )
    return [regex]::Replace(
        $noStyle,
        '<script\b[^>]*>[\s\S]*?</script>',
        '',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase -bor [System.Text.RegularExpressions.RegexOptions]::Singleline
    )
}

function Remove-CssComments {
    param([string]$Css)
    return [regex]::Replace(
        $Css,
        '/\*[\s\S]*?\*/',
        '',
        [System.Text.RegularExpressions.RegexOptions]::Singleline
    )
}

function Remove-BalancedAtBlock {
    param([string]$Css, [string]$HeaderPattern)
    $rx = [regex]::new($HeaderPattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $result = $Css
    while ($true) {
        $m = $rx.Match($result)
        if (-not $m.Success) { break }
        $openBrace = $result.IndexOf('{', $m.Index)
        if ($openBrace -lt 0) { break }
        $depth = 0
        $endIdx = -1
        for ($i = $openBrace; $i -lt $result.Length; $i++) {
            $ch = $result[$i]
            if ($ch -eq '{') { $depth++ }
            elseif ($ch -eq '}') {
                $depth--
                if ($depth -eq 0) {
                    $endIdx = $i
                    break
                }
            }
        }
        if ($endIdx -lt 0) { break }
        $result = $result.Substring(0, $m.Index) + $result.Substring($endIdx + 1)
    }
    return $result
}

function Remove-ElementByClass {
    param([string]$Html, [string]$ClassName)
    $pattern = '<(?<tag>header|div|nav|aside|section)\b[^>]*\bclass\s*=\s*["''][^"'']*\b' + [regex]::Escape($ClassName) + '\b[^"'']*["''][^>]*>'
    $rxOpen = [regex]::new($pattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $result = $Html
    $removed = 0

    while ($true) {
        $m = $rxOpen.Match($result)
        if (-not $m.Success) { break }
        $tag = $m.Groups["tag"].Value
        $tagPat = '</?' + [regex]::Escape($tag) + '\b[^>]*>'
        $rxTag = [regex]::new($tagPat, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        $depth = 0
        $endPos = -1
        $tagMatches = $rxTag.Matches($result, $m.Index)
        foreach ($tm in $tagMatches) {
            if ($tm.Value.StartsWith("</")) {
                $depth--
                if ($depth -eq 0) {
                    $endPos = $tm.Index + $tm.Length
                    break
                }
            } else {
                if (-not $tm.Value.EndsWith("/>")) {
                    $depth++
                }
            }
        }
        if ($endPos -lt 0) { break }
        $result = $result.Substring(0, $m.Index) + $result.Substring($endPos)
        $removed++
    }
    return @{ Html = $result; Count = $removed }
}

function Get-MimeType {
    param([string]$FilePath)
    $ext = [System.IO.Path]::GetExtension($FilePath).ToLowerInvariant()
    switch ($ext) {
        ".png"   { return "image/png" }
        ".jpg"   { return "image/jpeg" }
        ".jpeg"  { return "image/jpeg" }
        ".webp"  { return "image/webp" }
        ".gif"   { return "image/gif" }
        ".svg"   { return "image/svg+xml" }
        ".woff2" { return "font/woff2" }
        ".woff"  { return "font/woff" }
        ".ttf"   { return "font/ttf" }
        ".otf"   { return "font/otf" }
        default  { return "application/octet-stream" }
    }
}

function Parse-CssDeclarations {
    param([string]$Css)
    # Strip @layer review blocks completely before extracting rules
    $clean = Remove-CssComments $Css
    $clean = Remove-BalancedAtBlock -Css $clean -HeaderPattern '@layer\s+review\b'

    # Recursively extract leaf selector -> declarations pairs (unwrapping @layer, @media, @supports)
    $rules = New-Object System.Collections.Generic.List[object]

    $extractBlock = $null
    $extractBlock = {
        param([string]$Body, [bool]$InPrint = $false)
        $len = $Body.Length
        $pos = 0
        while ($pos -lt $len) {
            $brace = $Body.IndexOf('{', $pos)
            if ($brace -lt 0) { break }

            # Find preceding header segment (after last ';' or '}')
            $headerRaw = $Body.Substring($pos, $brace - $pos)
            $lastSemi = $headerRaw.LastIndexOf(';')
            if ($lastSemi -ge 0) {
                $headerRaw = $headerRaw.Substring($lastSemi + 1)
            }
            $header = $headerRaw.Trim()

            # Find matching closing brace
            $depth = 0
            $close = -1
            for ($i = $brace; $i -lt $len; $i++) {
                if ($Body[$i] -eq '{') { $depth++ }
                elseif ($Body[$i] -eq '}') {
                    $depth--
                    if ($depth -eq 0) {
                        $close = $i
                        break
                    }
                }
            }
            if ($close -lt 0) { break }

            $inner = $Body.Substring($brace + 1, $close - $brace - 1)
            if ($header -match '^@(layer|media|supports|document|container)\b') {
                $childPrint = $InPrint -or ($header -match '^@layer\s+print\b') -or ($header -match '^@media\b[^\{]*\bprint\b')
                & $extractBlock $inner $childPrint
            } elseif ($header -notmatch '^@(keyframes|-webkit-keyframes|font-face|page)\b') {
                $rules.Add([PSCustomObject]@{
                    Selector = $header
                    Body     = $inner
                    InPrint  = $InPrint
                })
            }
            $pos = $close + 1
        }
    }

    & $extractBlock $clean $false
    return $rules
}

function Test-IsZeroOrCircleRadius {
    param([string]$Value)
    $v = ($Value -replace '\s*!important\s*$', '').Trim().ToLowerInvariant()
    if ([string]::IsNullOrWhiteSpace($v)) { return $true }
    if ($v -in @("0", "0px", "0rem", "0em", "0%", "none", "inherit", "initial", "unset", "50%", "50% 50%")) {
        return $true
    }
    if ($v -match '^var\(\s*--r-(struct|control|chip|cta)\s*(,\s*0(px)?\s*)?\)$') {
        return $true
    }
    # Multi-value all-zeros e.g. "0px 0px 0px 0px"
    $tokens = $v -split '\s+'
    $allZero = $true
    foreach ($t in $tokens) {
        if ($t -eq "/") { continue }
        if ($t -notmatch '^0(px|rem|em|%)?$') {
            $allZero = $false
            break
        }
    }
    return $allZero
}

function Test-IsSub13PxFontSize {
    param([string]$Value)
    $v = ($Value -replace '\s*!important\s*$', '').Trim().ToLowerInvariant()
    if ($v -match '^(\d+(?:\.\d+)?)px$') {
        $px = [double]$Matches[1]
        if ($px -lt 13.0) { return @{ IsSmall = $true; Px = $px } }
    } elseif ($v -match '^(\d+(?:\.\d+)?)rem$') {
        $px = [double]$Matches[1] * 16.0
        if ($px -lt 12.99) { return @{ IsSmall = $true; Px = [math]::Round($px, 2) } }
    } elseif ($v -match '^(\d+(?:\.\d+)?)pt$') {
        $px = [double]$Matches[1] * (96.0 / 72.0)
        if ($px -lt 12.99) { return @{ IsSmall = $true; Px = [math]::Round($px, 2) } }
    }
    return @{ IsSmall = $false; Px = $null }
}

function Test-IsDevOrDecorativeSelector {
    param([string]$Selector)
    if ($Selector -match '\.(sp-demo-[a-z0-9_-]+|sp-review-[a-z0-9_-]+|sp-rv-[a-z0-9_-]+|sp-ann-pin|sp-sb-pill|sp-frame-sb-head)\b') {
        return $true
    }
    if ($Selector -match '::(before|after)\b') {
        return $true
    }
    return $false
}

function Test-IsFoundationLegacySmallSelector {
    param([string]$Selector, [string]$SourceLabel)
    if ($SourceLabel -match '(_base\.css|mono-grid\.bundle\.css|theme\.css)') {
        if ($Selector -match '\.(sp-range-meta|sp-deck-foot)\b') {
            return $true
        }
    }
    return $false
}

function Test-IsExternalUrl {
    param([string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return $false }
    $u = $Url.Trim()
    return ($u -match '^(https?:)?//')
}

function Get-HtmlTagAttribute {
    param([string]$TagText, [string]$AttrName)
    $pattern = '\b' + [regex]::Escape($AttrName) + '\s*=\s*(?:"([^"]*)"|''([^'']*)''|([^\s>]+))'
    $m = [regex]::Match($TagText, $pattern, [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if (-not $m.Success) { return $null }
    if ($m.Groups[1].Success) { return $m.Groups[1].Value }
    if ($m.Groups[2].Success) { return $m.Groups[2].Value }
    return $m.Groups[3].Value
}

# ============================================================================
# Command 1: QA — Deterministic Static Anti-Pattern & Red-Flag Audit
# ============================================================================

function Invoke-Qa {
    param(
        [string]$HtmlPath,
        [switch]$IsDistCheck,
        [switch]$WaiveAssumptionFlags
    )

    $fullPath = Resolve-AbsPath -PathValue $HtmlPath -MustExist
    $htmlDir  = [System.IO.Path]::GetDirectoryName($fullPath)
    $rawHtml   = Read-Utf8Text -FilePath $fullPath
    $cleanHtml = Remove-HtmlComments -Html $rawHtml
    $markupOnly = Remove-StyleAndScriptBlocks -Html $cleanHtml

    $distMode = $IsDistCheck.IsPresent -or ($fullPath -match '[/\\]dist[/\\]') -or ([System.IO.Path]::GetFileName($fullPath) -ieq 'interactive.html')

    # Extract <html> metadata attributes
    $htmlTagMatch = [regex]::Match($cleanHtml, '<html\b[^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $metaArchetype = if ($htmlTagMatch.Success) { Get-HtmlTagAttribute $htmlTagMatch.Value "data-archetype" } else { $null }
    $metaVocab     = if ($htmlTagMatch.Success) { Get-HtmlTagAttribute $htmlTagMatch.Value "data-vocab" } else { $null }
    $metaAccent    = if ($htmlTagMatch.Success) { Get-HtmlTagAttribute $htmlTagMatch.Value "data-accent" } else { $null }
    $metaRadius    = if ($htmlTagMatch.Success) { Get-HtmlTagAttribute $htmlTagMatch.Value "data-radius" } else { $null }

    $vAp01 = New-Object System.Collections.Generic.List[string]
    $vAp02 = New-Object System.Collections.Generic.List[string]
    $vAp12 = New-Object System.Collections.Generic.List[string]
    $vAp13 = New-Object System.Collections.Generic.List[string]
    $vAp17 = New-Object System.Collections.Generic.List[string]
    $notices = New-Object System.Collections.Generic.List[string]

    # --- Collect CSS sources: inline <style> blocks + linked local stylesheets ---
    $cssSources = New-Object System.Collections.Generic.List[object]

    $styleMatches = [regex]::Matches($cleanHtml, '<style\b([^>]*)>([\s\S]*?)</style>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $styleIdx = 0
    foreach ($sm in $styleMatches) {
        $styleIdx++
        $attrs = $sm.Groups[1].Value
        $inlinedFrom = Get-HtmlTagAttribute "<style $attrs>" "data-sp-inlined"
        $label = if ($inlinedFrom) { "inlined:$inlinedFrom" } else { "inline-<style>#$styleIdx" }
        $isLinkedFoundation = [bool]($inlinedFrom -and ($inlinedFrom -match '(_base\.css|mono-grid\.bundle\.css|theme\.css)'))
        $cssSources.Add([PSCustomObject]@{
            Label      = $label
            Css        = $sm.Groups[2].Value
            CheckAp17  = $true
            IsFoundation = $isLinkedFoundation
        })
    }

    $linkMatches = [regex]::Matches($cleanHtml, '<link\b[^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    foreach ($lm in $linkMatches) {
        $tag = $lm.Value
        $rel = Get-HtmlTagAttribute $tag "rel"
        $href = Get-HtmlTagAttribute $tag "href"
        if ([string]::IsNullOrWhiteSpace($href)) { continue }
        if (Test-IsExternalUrl $href) {
            if ($rel -and $rel -match '(stylesheet|preload|icon|font|modulepreload)') {
                $vAp13.Add("<link rel=`"$rel`" href=`"$href`">")
            }
            continue
        }
        if ($rel -and $rel.ToLowerInvariant() -eq "stylesheet") {
            $cssFull = [System.IO.Path]::GetFullPath((Join-Path $htmlDir $href))
            if (Test-Path -LiteralPath $cssFull) {
                $isFound = [bool]($href -match '(_base\.css|mono-grid\.bundle\.css|theme\.css)')
                $cssSources.Add([PSCustomObject]@{
                    Label        = "linked:$href"
                    Css          = (Read-Utf8Text -FilePath $cssFull)
                    CheckAp17    = (-not $isFound)
                    IsFoundation = $isFound
                })
            } else {
                $notices.Add("Linked stylesheet not found on disk: $href")
            }
        }
    }

    # --- Audit CSS Sources (AP-01, AP-02, AP-13, AP-17) ---
    foreach ($src in $cssSources) {
        $cleanCss = Remove-CssComments $src.Css

        # AP-13 in CSS: @import or url(http...)
        $importMatches = [regex]::Matches($cleanCss, '@import\s+(?:url\(\s*)?["'']?(?<url>(?:https?:)?//[^"''\)\s;]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        foreach ($im in $importMatches) {
            $vAp13.Add("$($src.Label) @import $($im.Groups['url'].Value)")
        }
        $urlMatches = [regex]::Matches($cleanCss, 'url\(\s*["'']?(?<url>(?:https?:)?//[^"''\)\s]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        foreach ($um in $urlMatches) {
            $vAp13.Add("$($src.Label) url($($um.Groups['url'].Value))")
        }

        $rules = Parse-CssDeclarations -Css $src.Css
        foreach ($rule in $rules) {
            $sel = ($rule.Selector -replace '\s+', ' ').Trim()
            $body = $rule.Body

            # AP-01: font-weight >= 700 or bold/bolder
            $fwMatches = [regex]::Matches($body, '(?<![a-zA-Z0-9-])font-weight\s*:\s*([^;\}]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
            foreach ($fw in $fwMatches) {
                $val = ($fw.Groups[1].Value -replace '\s*!important\s*$', '').Trim().ToLowerInvariant()
                $isBold = $false
                if ($val -in @("bold", "bolder")) { $isBold = $true }
                elseif ($val -match '^\d+$' -and [int]$val -ge 700) { $isBold = $true }
                if ($isBold) {
                    $vAp01.Add("$($src.Label) [$sel] font-weight: $val")
                }
            }

            # AP-02: border-radius != 0px / 50%
            $brMatches = [regex]::Matches($body, '(?<![a-zA-Z0-9-])border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;\}]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
            foreach ($br in $brMatches) {
                $val = $br.Groups[1].Value.Trim()
                if (-not (Test-IsZeroOrCircleRadius $val)) {
                    $vAp02.Add("$($src.Label) [$sel] border-radius: $val")
                }
            }

            # AP-02: radius CSS variables overridden to non-zero
            $rVarMatches = [regex]::Matches($body, '(--r-(?:struct|control|chip|cta))\s*:\s*([^;\}]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
            foreach ($rv in $rVarMatches) {
                $val = $rv.Groups[2].Value.Trim()
                if (-not (Test-IsZeroOrCircleRadius $val)) {
                    $vAp02.Add("$($src.Label) [$sel] $($rv.Groups[1].Value): $val")
                }
            }

            # AP-17: font-size < 13px (screen rules only; physical A4/print pt typography is exempt)
            if ($src.CheckAp17 -and -not $rule.InPrint) {
                if (-not (Test-IsDevOrDecorativeSelector $sel)) {
                    $fsMatches = [regex]::Matches($body, '(?<![a-zA-Z0-9-])font-size\s*:\s*([^;\}]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
                    foreach ($fs in $fsMatches) {
                        $val = $fs.Groups[1].Value.Trim()
                        $chk = Test-IsSub13PxFontSize $val
                        if ($chk.IsSmall) {
                            if (Test-IsFoundationLegacySmallSelector -Selector $sel -SourceLabel $src.Label) {
                                $notices.Add("Foundation CSS micro token: $($src.Label) [$sel] font-size: $val")
                            } else {
                                $vAp17.Add("$($src.Label) [$sel] font-size: $val ($($chk.Px)px < 13px)")
                            }
                        }
                    }
                }
            }
        }
    }

    # --- Audit Inline style="..." attributes & SVG font-weight (markup only, ignoring <style>/<script>) ---
    $inlineStyleTags = [regex]::Matches($markupOnly, '<(?<tag>[a-zA-Z][a-zA-Z0-9:-]*)\b(?<attrs>[^>]*\bstyle\s*=\s*(?:"[^"]*"|''[^'']*''))[^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    foreach ($ist in $inlineStyleTags) {
        $tagText = $ist.Value
        $tagName = $ist.Groups["tag"].Value.ToLowerInvariant()
        $cls = Get-HtmlTagAttribute $tagText "class"
        $styleVal = Get-HtmlTagAttribute $tagText "style"
        if ([string]::IsNullOrWhiteSpace($styleVal)) { continue }

        $isDevEl = [bool]($cls -and ($cls -match '\b(sp-demo-|sp-review-|sp-rv-)'))

        # AP-01 inline
        $fwMatches = [regex]::Matches($styleVal, '(?<![a-zA-Z0-9-])font-weight\s*:\s*([^;]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        foreach ($fw in $fwMatches) {
            $val = ($fw.Groups[1].Value -replace '\s*!important\s*$', '').Trim().ToLowerInvariant()
            if ($val -in @("bold", "bolder") -or ($val -match '^\d+$' -and [int]$val -ge 700)) {
                $vAp01.Add("inline <$tagName> style font-weight: $val")
            }
        }

        # AP-02 inline
        $brMatches = [regex]::Matches($styleVal, '(?<![a-zA-Z0-9-])border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        foreach ($br in $brMatches) {
            $val = $br.Groups[1].Value.Trim()
            if (-not (Test-IsZeroOrCircleRadius $val)) {
                $vAp02.Add("inline <$tagName> style border-radius: $val")
            }
        }

        # AP-13 inline url(...)
        $urlMatches = [regex]::Matches($styleVal, 'url\(\s*["'']?(?<url>(?:https?:)?//[^"''\)\s]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        foreach ($um in $urlMatches) {
            $vAp13.Add("inline <$tagName> style url($($um.Groups['url'].Value))")
        }

        # AP-17 inline font-size < 13px
        if (-not $isDevEl -and $tagName -ne "svg" -and $tagName -ne "text" -and $tagName -ne "tspan") {
            $fsMatches = [regex]::Matches($styleVal, '(?<![a-zA-Z0-9-])font-size\s*:\s*([^;]+)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
            foreach ($fs in $fsMatches) {
                $val = $fs.Groups[1].Value.Trim()
                $chk = Test-IsSub13PxFontSize $val
                if ($chk.IsSmall) {
                    $vAp17.Add("inline <$tagName> style font-size: $val ($($chk.Px)px < 13px)")
                }
            }
        }
    }

    # AP-01 SVG font-weight attribute >= 700 / bold
    $svgFwMatches = [regex]::Matches($markupOnly, '<text\b[^>]*\bfont-weight\s*=\s*["''](?<val>[^"'']+)["''][^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    foreach ($sfw in $svgFwMatches) {
        $val = $sfw.Groups["val"].Value.Trim().ToLowerInvariant()
        if ($val -in @("bold", "bolder") -or ($val -match '^\d+$' -and [int]$val -ge 700)) {
            $vAp01.Add("SVG <text font-weight=`"$val`">")
        }
    }

    # --- AP-13 External <script src>, <img src>, <source src>, <iframe src> ---
    $resTags = [regex]::Matches($cleanHtml, '<(?<tag>script|img|source|iframe|audio|video)\b[^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    foreach ($rt in $resTags) {
        $srcAttr = Get-HtmlTagAttribute $rt.Value "src"
        if (Test-IsExternalUrl $srcAttr) {
            $vAp13.Add("<$($rt.Groups['tag'].Value) src=`"$srcAttr`">")
        }
    }

    # --- AP-12 Flags & Dev Overlay Audit (flags counted on markupOnly so inlined CSS selectors never false-match) ---
    $assumptionCount = ([regex]::Matches($markupOnly, '\bdata-flag\s*=\s*["'']assumption["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)).Count
    $gapCount        = ([regex]::Matches($markupOnly, '\bdata-flag\s*=\s*["'']gap["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)).Count
    $densityCount    = ([regex]::Matches($markupOnly, '\bdata-flag\s*=\s*["'']density["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)).Count

    $hasReviewOverlay = [regex]::IsMatch($cleanHtml, '<script\b[^>]*\bsrc\s*=\s*["''][^"'']*review-overlay\.js[^"'']*["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $hasDemoBar       = [regex]::IsMatch($markupOnly, '<[a-zA-Z]+\b[^>]*\bclass\s*=\s*["''][^"'']*\bsp-demo-bar\b', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $hasLocalhost     = [regex]::IsMatch($markupOnly, '\b(?:src|href)\s*=\s*["'']https?://(?:localhost|127\.0\.0\.1)(?::\d+)?', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)

    if ($assumptionCount -gt 0) {
        if ($WaiveAssumptionFlags) {
            $notices.Add("AP-12 WAIVED (-AllowFlags): $assumptionCount unresolved data-flag=`"assumption`" present.")
        } else {
            $vAp12.Add("$assumptionCount unresolved data-flag=`"assumption`" (blocks release/pack until resolved)")
        }
    }

    if ($distMode) {
        if ($hasReviewOverlay) { $vAp12.Add("review-overlay.js script still present in dist deliverable") }
        if ($hasDemoBar)       { $vAp12.Add(".sp-demo-bar control bar still present in dist deliverable") }
        if ($hasLocalhost)     { $vAp12.Add("localhost/127.0.0.1 reference found in dist deliverable") }
    } else {
        if ($hasReviewOverlay) {
            $notices.Add("Dev authoring mode: review-overlay.js detected (auto-stripped on pack)")
        }
        if ($hasDemoBar) {
            $notices.Add("Dev authoring mode: .sp-demo-bar detected (auto-stripped on pack)")
        }
    }

    # --- Print Structured Report ---
    $modeLabel = if ($distMode) { "DIST (Release Gate)" } else { "AUTHORING (Source Audit)" }
    Write-Host ""
    Write-Host "========================================================================"
    Write-Host "  STUDIO PRESS STATIC QA REPORT"
    Write-Host "========================================================================"
    Write-Host ("  File      : {0}" -f $fullPath)
    Write-Host ("  Mode      : {0}" -f $modeLabel)
    Write-Host ("  Metadata  : archetype={0} | vocab={1} | accent={2} | radius={3}" -f `
        $(if ($metaArchetype) { $metaArchetype } else { "unset" }),
        $(if ($metaVocab)     { $metaVocab }     else { "unset" }),
        $(if ($metaAccent)    { $metaAccent }    else { "unset" }),
        $(if ($metaRadius)    { $metaRadius }    else { "unset" }))
    Write-Host ("  Flags     : assumption={0} | gap={1} | density={2}" -f $assumptionCount, $gapCount, $densityCount)
    Write-Host "------------------------------------------------------------------------"

    $checks = @(
        [PSCustomObject]@{ Id = "AP-01"; Name = "Font-Weight Limit (No >=700/bold)";      Items = $vAp01 },
        [PSCustomObject]@{ Id = "AP-02"; Name = "Sharp 0px Corners (Only 0px/50%)";       Items = $vAp02 },
        [PSCustomObject]@{ Id = "AP-12"; Name = "Red-Flag Gate & Clean Dist Overlay";     Items = $vAp12 },
        [PSCustomObject]@{ Id = "AP-13"; Name = "Zero External http/https CDN Assets";    Items = $vAp13 },
        [PSCustomObject]@{ Id = "AP-17"; Name = "Minimum Readable Font Size (>=13px)";    Items = $vAp17 }
    )

    $hardFailures = 0
    foreach ($c in $checks) {
        $cnt = $c.Items.Count
        $status = if ($cnt -eq 0) { "PASS" } else { "FAIL" }
        if ($cnt -gt 0) { $hardFailures += $cnt }
        Write-Host ("  [{0}] {1,-6} {2,-40} ({3} finding(s))" -f $status, $c.Id, $c.Name, $cnt)
        foreach ($item in $c.Items) {
            Write-Host ("         -> {0}" -f $item)
        }
    }

    if ($notices.Count -gt 0) {
        Write-Host "------------------------------------------------------------------------"
        foreach ($n in $notices) {
            Write-Host ("  [INFO] {0}" -f $n)
        }
    }

    Write-Host "========================================================================"
    $passed = ($hardFailures -eq 0)
    if ($passed) {
        Write-Host "  RESULT: PASS (0 hard violations)"
    } else {
        Write-Host ("  RESULT: FAIL ({0} hard violation(s))" -f $hardFailures)
    }
    Write-Host "========================================================================"
    Write-Host ""

    return [PSCustomObject]@{
        Passed          = $passed
        HardFailures    = $hardFailures
        AssumptionCount = $assumptionCount
        GapCount        = $gapCount
        DensityCount    = $densityCount
        Ap01Count       = $vAp01.Count
        Ap02Count       = $vAp02.Count
        Ap12Count       = $vAp12.Count
        Ap13Count       = $vAp13.Count
        Ap17Count       = $vAp17.Count
    }
}

# ============================================================================
# Command 2: PACK — Offline Single-File HTML Packer (< 2MB, file:// safe)
# ============================================================================

function Resolve-CssAssetsInline {
    param([string]$CssText, [string]$CssDir)

    # 1. Recursively inline local @import statements
    $importRx = [regex]::new(
        '@import\s+(?:url\(\s*)?["''](?<href>[^"'']+)["'']\s*\)?\s*;',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $resolved = $importRx.Replace($CssText, {
        param($m)
        $href = $m.Groups["href"].Value.Trim()
        if (Test-IsExternalUrl $href) {
            throw "AP-13 BLOCKED: External CSS @import forbidden in offline pack: $href"
        }
        $target = [System.IO.Path]::GetFullPath((Join-Path $CssDir $href))
        if (-not (Test-Path -LiteralPath $target)) {
            throw "Missing local CSS @import target: $target"
        }
        $subCss = Read-Utf8Text -FilePath $target
        $subDir = [System.IO.Path]::GetDirectoryName($target)
        return (Resolve-CssAssetsInline -CssText $subCss -CssDir $subDir)
    })

    # 2. Inline local url(...) assets as Base64 data URIs
    $urlRx = [regex]::new(
        'url\(\s*(["'']?)(?<ref>[^"''\)]+)\1\s*\)',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $resolved = $urlRx.Replace($resolved, {
        param($m)
        $ref = $m.Groups["ref"].Value.Trim()
        if ($ref.StartsWith("data:") -or $ref.StartsWith("#")) {
            return $m.Value
        }
        if (Test-IsExternalUrl $ref) {
            throw "AP-13 BLOCKED: External CSS url() forbidden in offline pack: $ref"
        }
        $cleanRef = ($ref -split '[\?#]')[0]
        $assetPath = [System.IO.Path]::GetFullPath((Join-Path $CssDir $cleanRef))
        if (Test-Path -LiteralPath $assetPath) {
            $bytes = [System.IO.File]::ReadAllBytes($assetPath)
            $b64 = [Convert]::ToBase64String($bytes)
            $mime = Get-MimeType $assetPath
            return "url(`"data:$mime;base64,$b64`")"
        }
        return $m.Value
    })

    return $resolved
}

function Write-ForceExportSidecar {
    param(
        [string]$OutDir,
        [string]$SourcePath,
        [PSCustomObject]$SourceQa,
        [PSCustomObject]$DistQa,
        [string[]]$FlagDetails
    )

    if ([string]::IsNullOrWhiteSpace($OutDir)) { return $null }
    if (-not (Test-Path -LiteralPath $OutDir)) {
        New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
    }
    $sidecarPath = Join-Path $OutDir "FORCE_EXPORT_WARNINGS.txt"
    $lines = New-Object System.Collections.Generic.List[string]
    $lines.Add("========================================================================")
    $lines.Add("  STUDIO PRESS EMERGENCY FORCE EXPORT REPORT")
    $lines.Add("========================================================================")
    $lines.Add(("  Exported At : {0}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz")))
    $lines.Add(("  Source File : {0}" -f $SourcePath))
    $lines.Add("  Mode        : -ForceExport (Emergency Deadline Override)")
    $lines.Add("------------------------------------------------------------------------")
    if ($null -ne $SourceQa) {
        $lines.Add(("  Source QA   : Passed={0} | HardFailures={1} | assumption={2} | gap={3} | density={4}" -f $SourceQa.Passed, $SourceQa.HardFailures, $SourceQa.AssumptionCount, $SourceQa.GapCount, $SourceQa.DensityCount))
        $lines.Add(("  By Rule     : AP-01={0} | AP-02={1} | AP-12={2} | AP-13={3} | AP-17={4}" -f $SourceQa.Ap01Count, $SourceQa.Ap02Count, $SourceQa.Ap12Count, $SourceQa.Ap13Count, $SourceQa.Ap17Count))
    }
    if ($null -ne $DistQa) {
        $lines.Add(("  Dist QA     : Passed={0} | HardFailures={1} | assumption={2} | gap={3} | density={4}" -f $DistQa.Passed, $DistQa.HardFailures, $DistQa.AssumptionCount, $DistQa.GapCount, $DistQa.DensityCount))
    }
    if ($FlagDetails -and $FlagDetails.Count -gt 0) {
        $lines.Add("------------------------------------------------------------------------")
        $lines.Add("  Unresolved Flag Notes:")
        foreach ($d in $FlagDetails) {
            $lines.Add(("    - {0}" -f $d))
        }
    }
    $lines.Add("------------------------------------------------------------------------")
    $lines.Add("  Reminder: Please resolve the warnings above after the urgent meeting.")
    $lines.Add("========================================================================")
    Write-Utf8Text -FilePath $sidecarPath -Text (($lines -join "`r`n") + "`r`n")
    return $sidecarPath
}

function Invoke-Pack {
    param(
        [string]$HtmlPath,
        [string]$OutHtmlPath,
        [switch]$WaiveAssumptionFlags,
        [switch]$ForceExport,
        [double]$BudgetMB = 2.0
    )

    $fullInput = Resolve-AbsPath -PathValue $HtmlPath -MustExist
    $htmlDir   = [System.IO.Path]::GetDirectoryName($fullInput)

    if ([string]::IsNullOrWhiteSpace($OutHtmlPath)) {
        $OutHtmlPath = Join-Path (Join-Path $htmlDir "dist") "interactive.html"
    }
    $fullOut = Resolve-AbsPath -PathValue $OutHtmlPath

    $html = Read-Utf8Text -FilePath $fullInput
    $cleanForFlags = Remove-StyleAndScriptBlocks -Html (Remove-HtmlComments -Html $html)

    # 1. Hard Red-Flag Gate: data-flag="assumption"
    $assumptionMatches = [regex]::Matches($cleanForFlags, '<[^>]*\bdata-flag\s*=\s*["'']assumption["''][^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $gapMatches = [regex]::Matches($cleanForFlags, '<[^>]*\bdata-flag\s*=\s*["''](?:assumption|gap)["''][^>]*>', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    $flagDetails = New-Object System.Collections.Generic.List[string]
    foreach ($fm in $gapMatches) {
        $ftype = Get-HtmlTagAttribute $fm.Value "data-flag"
        $fnote = Get-HtmlTagAttribute $fm.Value "data-flag-note"
        $fbid  = Get-HtmlTagAttribute $fm.Value "data-block-id"
        $flagDetails.Add(("flag={0} | block={1} | note={2}" -f $ftype, $(if ($fbid) { $fbid } else { "(none)" }), $(if ($fnote) { $fnote } else { "(no note)" })))
    }

    $effectiveWaive = $WaiveAssumptionFlags -or $ForceExport
    if ($assumptionMatches.Count -gt 0 -and -not $effectiveWaive) {
        Write-Host ""
        Write-Host "[PACK BLOCKED - AP-12] Found $($assumptionMatches.Count) unresolved data-flag=`"assumption`" in $fullInput"
        foreach ($am in $assumptionMatches) {
            $note = Get-HtmlTagAttribute $am.Value "data-flag-note"
            $bid  = Get-HtmlTagAttribute $am.Value "data-block-id"
            Write-Host ("  -> block={0} | note={1}" -f $(if ($bid) { $bid } else { "(none)" }), $(if ($note) { $note } else { "(no note)" }))
        }
        Write-Host "Resolve all assumption flags before delivery (or pass -ForceExport for emergency deadline export)."
        Write-Host ""
        return [PSCustomObject]@{ Success = $false; OutputPath = $fullOut; SizeBytes = 0; FlagDetails = $flagDetails.ToArray() }
    }

    if ($ForceExport -and $assumptionMatches.Count -gt 0) {
        Write-Host ""
        Write-Host "[EMERGENCY FORCE EXPORT] Bypassing $($assumptionMatches.Count) unresolved data-flag=`"assumption`" for urgent delivery."
    }

    # 2. Strip review-overlay.js script tags
    $reviewRx = [regex]::new(
        '[ \t]*<script\b[^>]*\bsrc\s*=\s*["''][^"'']*review-overlay\.js[^"'']*["''][^>]*>\s*</script>[ \t]*\r?\n?',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $strippedReviewCount = $reviewRx.Matches($html).Count
    $html = $reviewRx.Replace($html, '')

    # 3. Strip .sp-demo-bar container(s)
    $demoRes = Remove-ElementByClass -Html $html -ClassName "sp-demo-bar"
    $html = $demoRes.Html
    $strippedDemoCount = $demoRes.Count

    # 4. Force data-view="final" on <html> if wireframe/storyboard was left set
    $html = [regex]::Replace(
        $html,
        '(<html\b[^>]*\bdata-view\s*=\s*["''])(?:wireframe|storyboard)(["''])',
        '${1}final${2}',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )

    # Reference hashtable so regex evaluator scriptblocks mutate outer counters cleanly in PS 5.1
    $inlineCounts = @{ Css = 0; Js = 0; Img = 0 }

    # 4b. Mark emergency export metadata attribute if -ForceExport was used
    if ($ForceExport) {
        $html = [regex]::Replace(
            $html,
            '<html\b',
            '<html data-export-mode="force-emergency"',
            [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
        )
    }

    # 5. Inline all local <link rel="stylesheet" href="...">
    $linkRx = [regex]::new(
        '<link\b[^>]*>',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $html = $linkRx.Replace($html, {
        param($m)
        $tag = $m.Value
        $rel = Get-HtmlTagAttribute $tag "rel"
        $href = Get-HtmlTagAttribute $tag "href"
        if (-not $rel -or $rel.ToLowerInvariant() -ne "stylesheet" -or [string]::IsNullOrWhiteSpace($href)) {
            return $tag
        }
        if (Test-IsExternalUrl $href) {
            throw "AP-13 BLOCKED: External stylesheet link forbidden in offline pack: $href"
        }
        $cssFull = [System.IO.Path]::GetFullPath((Join-Path $htmlDir $href))
        if (-not (Test-Path -LiteralPath $cssFull)) {
            throw "Stylesheet file not found: $cssFull (referenced as $href)"
        }
        $cssRaw = Read-Utf8Text -FilePath $cssFull
        $cssDir = [System.IO.Path]::GetDirectoryName($cssFull)
        $cssResolved = Resolve-CssAssetsInline -CssText $cssRaw -CssDir $cssDir
        $inlineCounts.Css = $inlineCounts.Css + 1
        $safeHref = $href.Replace('"', '&quot;')
        return "<style data-sp-inlined=`"$safeHref`">`n$cssResolved`n</style>"
    })

    # 6. Inline all remaining local <script src="...">...</script>
    $scriptRx = [regex]::new(
        '<script\b([^>]*)\bsrc\s*=\s*(?:"([^"]+)"|''([^'']+)'')([^>]*)>\s*</script>',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $html = $scriptRx.Replace($html, {
        param($m)
        $src = if ($m.Groups[2].Success) { $m.Groups[2].Value } else { $m.Groups[3].Value }
        if (Test-IsExternalUrl $src) {
            throw "AP-13 BLOCKED: External script src forbidden in offline pack: $src"
        }
        $jsFull = [System.IO.Path]::GetFullPath((Join-Path $htmlDir $src))
        if (-not (Test-Path -LiteralPath $jsFull)) {
            throw "Script file not found: $jsFull (referenced as $src)"
        }
        $jsRaw = Read-Utf8Text -FilePath $jsFull
        $jsSafe = [regex]::Replace($jsRaw, '</script', '<\/script', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
        $inlineCounts.Js = $inlineCounts.Js + 1
        $safeSrc = $src.Replace('"', '&quot;')
        return "<script data-sp-inlined=`"$safeSrc`">`n$jsSafe`n</script>"
    })

    # 7. Inline local <img src="..."> assets
    $imgRx = [regex]::new(
        '<img\b[^>]*>',
        [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
    )
    $html = $imgRx.Replace($html, {
        param($m)
        $tag = $m.Value
        $src = Get-HtmlTagAttribute $tag "src"
        if ([string]::IsNullOrWhiteSpace($src) -or $src.StartsWith("data:")) {
            return $tag
        }
        if (Test-IsExternalUrl $src) {
            throw "AP-13 BLOCKED: External image src forbidden in offline pack: $src"
        }
        $cleanSrc = ($src -split '[\?#]')[0]
        $imgFull = [System.IO.Path]::GetFullPath((Join-Path $htmlDir $cleanSrc))
        if (-not (Test-Path -LiteralPath $imgFull)) {
            throw "Image file not found: $imgFull (referenced as $src)"
        }
        $bytes = [System.IO.File]::ReadAllBytes($imgFull)
        $b64 = [Convert]::ToBase64String($bytes)
        $mime = Get-MimeType $imgFull
        $dataUri = "data:$mime;base64,$b64"
        $inlineCounts.Img = $inlineCounts.Img + 1
        return [regex]::Replace(
            $tag,
            '(\bsrc\s*=\s*)(?:"[^"]*"|''[^'']*'')',
            ('${1}"' + $dataUri + '"'),
            [System.Text.RegularExpressions.RegexOptions]::IgnoreCase
        )
    })

    # 8. Write packed single-file HTML and check < 2MB budget
    Write-Utf8Text -FilePath $fullOut -Text $html
    $sizeBytes = (Get-Item -LiteralPath $fullOut).Length
    $sizeKB    = [math]::Round($sizeBytes / 1024.0, 2)
    $sizeMB    = [math]::Round($sizeBytes / (1024.0 * 1024.0), 3)
    $limitBytes = [long]($BudgetMB * 1024 * 1024)

    Write-Host ""
    Write-Host "========================================================================"
    Write-Host "  STUDIO PRESS OFFLINE PACK REPORT"
    Write-Host "========================================================================"
    Write-Host ("  Input     : {0}" -f $fullInput)
    Write-Host ("  Output    : {0}" -f $fullOut)
    Write-Host ("  Inlined   : CSS={0} | JS={1} | IMG={2}" -f $inlineCounts.Css, $inlineCounts.Js, $inlineCounts.Img)
    Write-Host ("  Stripped  : review-overlay.js={0} | .sp-demo-bar={1}" -f $strippedReviewCount, $strippedDemoCount)
    Write-Host ("  File Size : {0} KB ({1} MB) / Budget: {2} MB" -f $sizeKB, $sizeMB, $BudgetMB)
    Write-Host "========================================================================"

    if ($sizeBytes -gt $limitBytes) {
        if ($ForceExport) {
            Write-Host ("  [EMERGENCY WARN] Output exceeds {0} MB offline budget ({1} MB), continuing due to -ForceExport." -f $BudgetMB, $sizeMB)
        } else {
            Write-Host ("  RESULT: FAIL - Output exceeds {0} MB offline single-file budget!" -f $BudgetMB)
            Write-Host ""
            return [PSCustomObject]@{ Success = $false; OutputPath = $fullOut; SizeBytes = $sizeBytes; FlagDetails = $flagDetails.ToArray() }
        }
    }

    if ($ForceExport) {
        $packSidecar = Write-ForceExportSidecar -OutDir ([System.IO.Path]::GetDirectoryName($fullOut)) -SourcePath $fullInput -SourceQa $null -DistQa $null -FlagDetails $flagDetails.ToArray()
        Write-Host ("  RESULT: EMERGENCY PASS (-ForceExport) | Warnings logged: {0}" -f $packSidecar)
    } else {
        Write-Host "  RESULT: PASS (Self-contained file:// deliverable ready)"
    }
    Write-Host ""
    return [PSCustomObject]@{ Success = $true; OutputPath = $fullOut; SizeBytes = $sizeBytes; FlagDetails = $flagDetails.ToArray() }
}

# ============================================================================
# Command 3: PDF — Headless Chrome / Edge Vector PDF Export
# ============================================================================

function Find-HeadlessBrowser {
    $candidates = @(
        "C:\Program Files\Google\Chrome\Application\chrome.exe",
        "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    return $null
}

function Invoke-Pdf {
    param(
        [string]$HtmlPath,
        [string]$OutPdfPath
    )

    $fullInput = Resolve-AbsPath -PathValue $HtmlPath -MustExist
    if ([string]::IsNullOrWhiteSpace($OutPdfPath)) {
        $baseDir  = [System.IO.Path]::GetDirectoryName($fullInput)
        $baseName = [System.IO.Path]::GetFileNameWithoutExtension($fullInput)
        $OutPdfPath = Join-Path $baseDir ($baseName + ".pdf")
    }
    $fullOut = Resolve-AbsPath -PathValue $OutPdfPath
    $outParent = [System.IO.Path]::GetDirectoryName($fullOut)
    if (-not [string]::IsNullOrWhiteSpace($outParent) -and -not (Test-Path -LiteralPath $outParent)) {
        New-Item -ItemType Directory -Path $outParent -Force | Out-Null
    }

    $browser = Find-HeadlessBrowser
    if (-not $browser) {
        Write-Host "[PDF FAIL] Neither Google Chrome nor Microsoft Edge was found in standard Windows paths."
        return [PSCustomObject]@{ Success = $false; OutputPath = $fullOut; SizeBytes = 0 }
    }

    # Use space-free temp path so Chromium --print-to-pdf never silently drops paths with spaces
    $tempRoot = if ($env:TEMP -and ($env:TEMP -notmatch '\s')) { $env:TEMP } else { "C:\Windows\Temp" }
    $runId = [System.Guid]::NewGuid().ToString("N").Substring(0, 12)
    $tempPdf     = Join-Path $tempRoot ("sp_print_" + $runId + ".pdf")
    $tempProfile = Join-Path $tempRoot ("sp_prof_" + $runId)

    $fileUri = ([System.Uri]::new($fullInput)).AbsoluteUri

    $args = @(
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--user-data-dir=$tempProfile",
        "--print-to-pdf=$tempPdf",
        "--no-pdf-header-footer",
        $fileUri
    )

    try {
        Write-Host ("  [PDF] Browser : {0}" -f $browser)
        Write-Host ("  [PDF] Source  : {0}" -f $fileUri)

        $proc = Start-Process -FilePath $browser -ArgumentList $args -Wait -PassThru -NoNewWindow

        if (-not (Test-Path -LiteralPath $tempPdf)) {
            Write-Host ("[PDF FAIL] Browser exited ({0}) without producing PDF at {1}." -f $proc.ExitCode, $tempPdf)
            Write-Host "  Hint: Headless Chrome/Edge on Windows requires running outside restricted sandboxes."
            return [PSCustomObject]@{ Success = $false; OutputPath = $fullOut; SizeBytes = 0 }
        }

        $pdfBytes = [System.IO.File]::ReadAllBytes($tempPdf)
        if ($pdfBytes.Length -lt 5 -or [System.Text.Encoding]::ASCII.GetString($pdfBytes, 0, 5) -ne "%PDF-") {
            Write-Host "[PDF FAIL] Generated file is empty or not a valid PDF header."
            return [PSCustomObject]@{ Success = $false; OutputPath = $fullOut; SizeBytes = 0 }
        }

        Copy-Item -LiteralPath $tempPdf -Destination $fullOut -Force
        $sizeKB = [math]::Round($pdfBytes.Length / 1024.0, 2)

        Write-Host ""
        Write-Host "========================================================================"
        Write-Host "  STUDIO PRESS VECTOR PDF EXPORT"
        Write-Host "========================================================================"
        Write-Host ("  Input     : {0}" -f $fullInput)
        Write-Host ("  Output    : {0}" -f $fullOut)
        Write-Host ("  File Size : {0} KB" -f $sizeKB)
        Write-Host "  RESULT    : PASS"
        Write-Host "========================================================================"
        Write-Host ""

        return [PSCustomObject]@{ Success = $true; OutputPath = $fullOut; SizeBytes = $pdfBytes.Length }
    } finally {
        if (Test-Path -LiteralPath $tempPdf) {
            Remove-Item -LiteralPath $tempPdf -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path -LiteralPath $tempProfile) {
            Remove-Item -LiteralPath $tempProfile -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

# ============================================================================
# Command 4: BUILD — Dual-Pack Pipeline (qa -> pack -> dist-qa -> pdf)
# ============================================================================

function Invoke-Build {
    param(
        [string]$HtmlPath,
        [string]$TargetDir,
        [switch]$WaiveAssumptionFlags,
        [switch]$ForceExport,
        [double]$BudgetMB = 2.0
    )

    $fullInput = Resolve-AbsPath -PathValue $HtmlPath -MustExist
    if ([string]::IsNullOrWhiteSpace($TargetDir)) {
        $TargetDir = Join-Path ([System.IO.Path]::GetDirectoryName($fullInput)) "dist"
    }
    $fullOutDir = Resolve-AbsPath -PathValue $TargetDir
    if (-not (Test-Path -LiteralPath $fullOutDir)) {
        New-Item -ItemType Directory -Path $fullOutDir -Force | Out-Null
    }

    $interactivePath = Join-Path $fullOutDir "interactive.html"
    $readingPdfPath  = Join-Path $fullOutDir "reading.pdf"

    Write-Host ""
    Write-Host ">>> [BUILD 1/4] Running source static QA..."
    $qa1 = Invoke-Qa -HtmlPath $fullInput -IsDistCheck:$false -WaiveAssumptionFlags:($WaiveAssumptionFlags -or $ForceExport)
    if (-not $qa1.Passed) {
        if ($ForceExport) {
            Write-Host ("[EMERGENCY FORCE EXPORT] Bypassing {0} source QA violation(s) and continuing build..." -f $qa1.HardFailures)
        } else {
            Write-Host "[BUILD ABORTED] Source QA failed. Fix violations before packing (or re-run with -ForceExport for emergency deadline delivery)."
            return $false
        }
    }

    Write-Host ">>> [BUILD 2/4] Packing offline single-file interactive.html..."
    $packRes = Invoke-Pack -HtmlPath $fullInput -OutHtmlPath $interactivePath -WaiveAssumptionFlags:$WaiveAssumptionFlags -ForceExport:$ForceExport -BudgetMB $BudgetMB
    if (-not $packRes.Success) {
        Write-Host "[BUILD ABORTED] Offline pack failed."
        return $false
    }

    Write-Host ">>> [BUILD 3/4] Auditing packed dist deliverable (AP-12 / AP-13 / craft check)..."
    $qa2 = Invoke-Qa -HtmlPath $interactivePath -IsDistCheck:$true -WaiveAssumptionFlags:($WaiveAssumptionFlags -or $ForceExport)
    if (-not $qa2.Passed) {
        if ($ForceExport) {
            Write-Host ("[EMERGENCY FORCE EXPORT] Bypassing {0} dist QA violation(s) and continuing PDF export..." -f $qa2.HardFailures)
        } else {
            Write-Host "[BUILD ABORTED] Packed deliverable failed dist QA (or re-run with -ForceExport for emergency deadline delivery)."
            return $false
        }
    }

    Write-Host ">>> [BUILD 4/4] Exporting vector reading.pdf from packed interactive.html..."
    $pdfRes = Invoke-Pdf -HtmlPath $interactivePath -OutPdfPath $readingPdfPath
    if (-not $pdfRes.Success) {
        Write-Host "[BUILD ABORTED] Vector PDF export failed."
        return $false
    }

    $htmlKB = [math]::Round($packRes.SizeBytes / 1024.0, 2)
    $pdfKB  = [math]::Round($pdfRes.SizeBytes / 1024.0, 2)
    $sidecarPath = $null
    if ($ForceExport) {
        $sidecarPath = Write-ForceExportSidecar -OutDir $fullOutDir -SourcePath $fullInput -SourceQa $qa1 -DistQa $qa2 -FlagDetails $packRes.FlagDetails
    }

    Write-Host "========================================================================"
    if ($ForceExport) {
        Write-Host "  STUDIO PRESS DUAL-PACK BUILD COMPLETE (EMERGENCY FORCE EXPORT)"
    } else {
        Write-Host "  STUDIO PRESS DUAL-PACK BUILD COMPLETE"
    }
    Write-Host "========================================================================"
    Write-Host ("  interactive.html : {0} ({1} KB)" -f $interactivePath, $htmlKB)
    Write-Host ("  reading.pdf      : {0} ({1} KB)" -f $readingPdfPath, $pdfKB)
    if ($sidecarPath) {
        Write-Host ("  warnings log     : {0}" -f $sidecarPath)
    }
    Write-Host "========================================================================"
    Write-Host ""
    return $true
}

# ============================================================================
# Command 5: SYNC-DIST — Regenerate Single-Source Vocabulary Bundles
# ============================================================================

function Invoke-SyncDist {
    $repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
    $baseCssPath = Join-Path $repoRoot "01-vocabularies\_base.css"
    if (-not (Test-Path -LiteralPath $baseCssPath)) {
        throw "Base CSS not found: $baseCssPath"
    }
    $baseCss = Read-Utf8Text -FilePath $baseCssPath
    $distDir = Join-Path $repoRoot "01-vocabularies\dist"
    if (-not (Test-Path -LiteralPath $distDir)) {
        New-Item -ItemType Directory -Path $distDir -Force | Out-Null
    }

    $vocabs = @("mono-grid", "stone-editorial")
    Write-Host ""
    Write-Host "========================================================================"
    Write-Host "  STUDIO PRESS SYNC-DIST (Single-Source CSS Bundles & Skill Mirrors)"
    Write-Host "========================================================================"

    foreach ($v in $vocabs) {
        $themePath = Join-Path $repoRoot ("01-vocabularies\" + $v + "\theme.css")
        if (-not (Test-Path -LiteralPath $themePath)) {
            throw "Theme CSS not found: $themePath"
        }
        $themeCss = Read-Utf8Text -FilePath $themePath
        $banner = "/* Auto-generated by studio-press.ps1 -Command sync-dist (`"$v`"). Do not edit directly; edit 01-vocabularies/_base.css and 01-vocabularies/$v/theme.css. */`n"
        $bundle = $banner + $baseCss.TrimEnd() + "`n`n" + $themeCss.TrimStart()
        if ($bundle -match '@import\s') {
            throw "Unexpected @import detected in generated bundle for $v"
        }
        $outPath = Join-Path $distDir ($v + ".bundle.css")
        Write-Utf8Text -FilePath $outPath -Text $bundle
        $bytes = (Get-Item -LiteralPath $outPath).Length
        Write-Host ("  [OK] {0,-28} ({1} bytes, 0 @import)" -f ($v + ".bundle.css"), $bytes)
    }

    $skillSrc = Join-Path $repoRoot ".agents\skills\studio-press\SKILL.md"
    if (Test-Path -LiteralPath $skillSrc) {
        $skillText = Read-Utf8Text -FilePath $skillSrc
        $skillMirrors = @(
            ".workbuddy\skills\studio-press\SKILL.md",
            ".codebuddy\skills\studio-press\SKILL.md",
            ".zcode\skills\studio-press\SKILL.md",
            ".deepcode\skills\studio-press\SKILL.md"
        )
        foreach ($relTarget in $skillMirrors) {
            $destPath = Join-Path $repoRoot $relTarget
            Write-Utf8Text -FilePath $destPath -Text $skillText
            $mBytes = (Get-Item -LiteralPath $destPath).Length
            Write-Host ("  [OK] Mirrored SKILL.md -> {0} ({1} bytes)" -f $relTarget, $mBytes)
        }
    } else {
        Write-Host "  [INFO] .agents/skills/studio-press/SKILL.md not found; skipped skill mirroring."
    }

    Write-Host "========================================================================"
    Write-Host ""
    return $true
}

# ============================================================================
# Command 6: NEW — Scaffold Project from Archetype Starter
# ============================================================================

function Invoke-NewProject {
    param(
        [string]$ProjectName,
        [string]$ArchetypeKind,
        [string]$VocabKind
    )

    if ([string]::IsNullOrWhiteSpace($ProjectName)) {
        throw "-Name <project-slug> is required for -Command new."
    }
    if ($ProjectName -match '[\\/:*?"<>|\s]') {
        throw "Project slug must not contain spaces or path characters: $ProjectName"
    }

    $repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
    $starterPath = Join-Path $repoRoot ("02-primitives\layouts\" + $ArchetypeKind + "-starter.html")
    if (-not (Test-Path -LiteralPath $starterPath)) {
        throw "Archetype starter not found: $starterPath"
    }

    $projDir = Join-Path $repoRoot ("projects\" + $ProjectName)
    if (Test-Path -LiteralPath $projDir) {
        throw "Project directory already exists (refusing to overwrite): $projDir"
    }
    New-Item -ItemType Directory -Path $projDir -Force | Out-Null

    $html = Read-Utf8Text -FilePath $starterPath
    $initialView = if ($ArchetypeKind -eq "brief") { "final" } else { "wireframe" }

    # Set data-vocab and initial data-view per AGENTS.md dual-speed workflow gate
    $html = [regex]::Replace($html, '\bdata-vocab\s*=\s*"[^"]*"', ('data-vocab="' + $VocabKind + '"'), [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if ($html -match '\bdata-view\s*=\s*"[^"]*"') {
        $html = [regex]::Replace($html, '\bdata-view\s*=\s*"[^"]*"', ('data-view="' + $initialView + '"'), [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    } else {
        $html = [regex]::Replace($html, '<html\b', ('<html data-view="' + $initialView + '"'), [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    }

    $indexOut = Join-Path $projDir "index.html"
    Write-Utf8Text -FilePath $indexOut -Text $html

    $today = (Get-Date).ToString("yyyy-MM-dd")
    $gateNote = if ($ArchetypeKind -eq "brief") {
        "Fast-track (`brief`): initial `data-view=`"final`"`, resolve inline red/orange flags before packing."
    } else {
        "5-step hard gate (`$ArchetypeKind`): starts in `data-view=`"wireframe`"`; review/annotate storyboard & clear all `assumption` flags before final visual sign-off."
    }

    $briefText = @"
# $ProjectName

- **Created**: $today
- **Archetype**: ``$ArchetypeKind``
- **Vocabulary**: ``$VocabKind`` (accent: ``mono``, radius: ``sharp``)
- **Workflow Gate**: $gateNote

## Audience & Goal

- [ ] Fill target audience, core takeaway, and source materials before clearing flags.

## Deliverables

- ``dist/interactive.html`` (offline single-file `<2MB`)
- ``dist/reading.pdf`` (vector print/mobile edition)
"@
    $briefOut = Join-Path $projDir "brief.md"
    Write-Utf8Text -FilePath $briefOut -Text $briefText

    Write-Host ""
    Write-Host "========================================================================"
    Write-Host "  STUDIO PRESS NEW PROJECT SCAFFOLDED"
    Write-Host "========================================================================"
    Write-Host ("  Directory  : {0}" -f $projDir)
    Write-Host ("  Archetype  : {0} (initial view: {1})" -f $ArchetypeKind, $initialView)
    Write-Host ("  Vocabulary : {0}" -f $VocabKind)
    Write-Host ("  Files      : index.html, brief.md")
    Write-Host "========================================================================"
    Write-Host ""
    return $true
}

# ============================================================================
# Entrypoint Dispatch
# ============================================================================

try {
    switch ($Command) {
        "qa" {
            if ([string]::IsNullOrWhiteSpace($script:InputArg)) { throw "-Input is required for qa." }
            $res = Invoke-Qa -HtmlPath $script:InputArg -IsDistCheck:$Dist -WaiveAssumptionFlags:$AllowFlags
            if ($res.Passed) { exit 0 } else { exit 1 }
        }
        "pack" {
            if ([string]::IsNullOrWhiteSpace($script:InputArg)) { throw "-Input is required for pack." }
            $res = Invoke-Pack -HtmlPath $script:InputArg -OutHtmlPath $Out -WaiveAssumptionFlags:$AllowFlags -ForceExport:$ForceExport -BudgetMB $MaxSizeMB
            if ($res.Success) { exit 0 } else { exit 1 }
        }
        "pdf" {
            if ([string]::IsNullOrWhiteSpace($script:InputArg)) { throw "-Input is required for pdf." }
            $res = Invoke-Pdf -HtmlPath $script:InputArg -OutPdfPath $Out
            if ($res.Success) { exit 0 } else { exit 1 }
        }
        "build" {
            if ([string]::IsNullOrWhiteSpace($script:InputArg)) { throw "-Input is required for build." }
            $ok = Invoke-Build -HtmlPath $script:InputArg -TargetDir $OutDir -WaiveAssumptionFlags:$AllowFlags -ForceExport:$ForceExport -BudgetMB $MaxSizeMB
            if ($ok) { exit 0 } else { exit 1 }
        }
        "sync-dist" {
            $ok = Invoke-SyncDist
            if ($ok) { exit 0 } else { exit 1 }
        }
        "new" {
            $ok = Invoke-NewProject -ProjectName $Name -ArchetypeKind $Archetype -VocabKind $Vocab
            if ($ok) { exit 0 } else { exit 1 }
        }
    }
} catch {
    Write-Host ""
    Write-Host ("[STUDIO PRESS ERROR] {0}" -f $_.Exception.Message)
    Write-Host ""
    exit 1
}
