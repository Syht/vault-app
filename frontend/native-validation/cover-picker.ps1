#requires -Version 7.4
param(
    [Parameter(Mandatory)]
    [int] $VaultProcessId,

    [string] $Selection
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$condition = [Windows.Automation.AndCondition]::new(
    [Windows.Automation.PropertyCondition]::new(
        [Windows.Automation.AutomationElement]::ProcessIdProperty, $VaultProcessId),
    [Windows.Automation.PropertyCondition]::new(
        [Windows.Automation.AutomationElement]::ClassNameProperty, '#32770')
)
$deadline = [DateTime]::UtcNow.AddSeconds(10)
$dialog = $null
while (!$dialog -and [DateTime]::UtcNow -lt $deadline) {
    $dialog = [Windows.Automation.AutomationElement]::RootElement.FindFirst(
        [Windows.Automation.TreeScope]::Children, $condition)
    if (!$dialog) {
        # The picker owned by the Tauri window can be nested in its UI Automation tree.
        $handle = (Get-Process -Id $VaultProcessId).MainWindowHandle
        if ($handle -ne [IntPtr]::Zero) {
            $owner = [Windows.Automation.AutomationElement]::FromHandle($handle)
            $dialog = $owner.FindFirst([Windows.Automation.TreeScope]::Descendants, $condition)
        }
    }
    if (!$dialog) { Start-Sleep -Milliseconds 100 }
}
if (!$dialog) { throw 'The Vault native file dialog did not open on this desktop.' }

function Find-DialogControl([string] $AutomationId) {
    $dialog.FindFirst(
        [Windows.Automation.TreeScope]::Descendants,
        [Windows.Automation.PropertyCondition]::new(
            [Windows.Automation.AutomationElement]::AutomationIdProperty, $AutomationId))
}

if ($Selection) {
    $path = (Resolve-Path -LiteralPath $Selection).Path
    $name = Find-DialogControl '1148'
    if (!$name) { throw 'The native file name control is unavailable.' }
    if ($name.Current.ControlType -ne [Windows.Automation.ControlType]::Edit) {
        $name = $name.FindFirst(
            [Windows.Automation.TreeScope]::Descendants,
            [Windows.Automation.PropertyCondition]::new(
                [Windows.Automation.AutomationElement]::ControlTypeProperty,
                [Windows.Automation.ControlType]::Edit))
    }
    $value = $name.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
    $value.SetValue($path)
    if ($value.Current.Value -ne $path) { throw 'The picker did not accept the fixture path.' }
}
# Shell list items can reuse numeric automation IDs. Only invoke the native action button.
$buttonId = if ($Selection) { '1' } else { '2' }
$buttonCondition = [Windows.Automation.AndCondition]::new(
    [Windows.Automation.PropertyCondition]::new(
        [Windows.Automation.AutomationElement]::AutomationIdProperty, $buttonId),
    [Windows.Automation.PropertyCondition]::new(
        [Windows.Automation.AutomationElement]::ClassNameProperty, 'Button')
)
$action = $dialog.FindFirst([Windows.Automation.TreeScope]::Descendants, $buttonCondition)
if (!$action) { throw 'The native dialog action is unavailable.' }
$action.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
