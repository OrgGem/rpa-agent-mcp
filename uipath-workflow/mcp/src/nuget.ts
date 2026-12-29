// Offline first-level requirements. UiPath Official feed, .nuspec metadata only.
export type DependencyGroup = {tfm:string; requires:Record<string,string>};
export const nuget: Record<string,{nuspecSha256:string; Windows?: DependencyGroup; Legacy?: DependencyGroup}> = {
  "UiPath.Excel.Activities/2.11.4": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.87.1",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.5.0",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.4.1"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.12.1",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.4.1"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "689ce95587577e17e35b6bf30e7a4360bf9bf74e9c220798a625d5f99bb773bc"
  },
  "UiPath.Excel.Activities/2.16.1": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.7.2",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "4.7.1",
        "UiPath.Platform": "22.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.12.1",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "4.7.1",
        "UiPath.Platform": "22.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "9605271b9a16145eebbd5870adc57345c0f886997b4df5a1570eb2353f67ff19"
  },
  "UiPath.Excel.Activities/2.16.4": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.7.2",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "4.5.1",
        "UiPath.Platform": "22.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.12.1",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "4.5.1",
        "UiPath.Platform": "22.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "d27ed2b415837ce87163b131c988ec28f6c1aa84c05c4718d612141a27bf8c9c"
  },
  "UiPath.Excel.Activities/2.22.2": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.7.2",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "6.0.0",
        "UiPath.Platform": "23.10.0",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.12.1",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "6.0.0",
        "UiPath.Platform": "23.10.0",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "b4e9d71b4b535aa9389755fd2a7c9e6b131776de125aab00f812142544b50645"
  },
  "UiPath.Excel.Activities/2.22.4": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.7.2",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "6.0.0",
        "UiPath.Platform": "23.10.0",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.95.4",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.12.1",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.5",
        "SharpZipLib": "1.3.3",
        "System.Text.Encoding.CodePages": "6.0.0",
        "UiPath.Platform": "23.10.0",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "6fdc72e2a523e8818b9ac3723952a00305b5c000700ff5b89d4d474c12b00c0c"
  },
  "UiPath.Excel.Activities/2.23.5": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.100.3",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.16.0",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.6",
        "SharpZipLib": "1.4.2",
        "System.Drawing.Common": "6.0.0",
        "System.Formats.Asn1": "6.0.1",
        "System.Net.Http": "4.3.4",
        "System.Text.Encoding.CodePages": "4.5.1",
        "System.Text.RegularExpressions": "4.3.1",
        "UiPath.Platform": "24.10.3",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.100.3",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.16.0",
        "Microsoft.VisualStudio.OLE.Interop": "16.7.30328.74",
        "NPOI": "2.5.6",
        "SharpZipLib": "1.4.2",
        "System.Drawing.Common": "6.0.0",
        "System.Formats.Asn1": "6.0.1",
        "System.Net.Http": "4.3.4",
        "System.Text.Encoding.CodePages": "6.0.0",
        "System.Text.RegularExpressions": "4.3.1",
        "UiPath.CodedWorkflows": "24.10.0",
        "UiPath.Platform": "24.10.3",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "d6ca33389e4c0625deb7b18fa6d7489c5acebedc55ee38189f6de6a82f763a6e"
  },
  "UiPath.Excel.Activities/2.24.4": {
    "Legacy": {
      "requires": {
        "ClosedXML": "0.100.3",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.16.0",
        "NPOI": "2.5.6",
        "SharpZipLib": "1.4.2",
        "System.Drawing.Common": "6.0.0",
        "System.Formats.Asn1": "6.0.1",
        "System.IO.Packaging": "6.0.1",
        "System.Net.Http": "4.3.4",
        "System.Text.Encoding.CodePages": "4.5.1",
        "System.Text.RegularExpressions": "4.3.1",
        "UiPath.OfficeLibs": "1.0.0",
        "UiPath.Platform": "24.10.3",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "ClosedXML": "0.100.3",
        "CsvHelper": "15.0.5",
        "DocumentFormat.OpenXml": "2.16.0",
        "NPOI": "2.5.6",
        "SharpZipLib": "1.4.2",
        "System.Drawing.Common": "6.0.0",
        "System.Formats.Asn1": "6.0.1",
        "System.IO.Packaging": "6.0.1",
        "System.Net.Http": "4.3.4",
        "System.Text.Encoding.CodePages": "6.0.0",
        "System.Text.RegularExpressions": "4.3.1",
        "UiPath.CodedWorkflows": "24.10.1",
        "UiPath.OfficeLibs": "1.0.0",
        "UiPath.Platform": "24.10.3",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "5e2b184dd951b2315c6153ef78ebd76e94d72eebbcf8780c386aca955834ebc5"
  },
  "UiPath.Mail.Activities/1.12.3": {
    "Legacy": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.43.0.1872",
        "Google.Apis.Gmail.v1": "1.43.0.1859",
        "Google.Apis.PeopleService.v1": "1.43.0.1876",
        "MailKit": "2.10.0",
        "Microsoft.Exchange.WebServices": "2.2.0",
        "Microsoft.Extensions.FileSystemGlobbing": "5.0.0",
        "Microsoft.Identity.Client": "4.32.0",
        "Microsoft.Identity.Client.Desktop": "4.32.0",
        "Newtonsoft.Json": "11.0.2",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.3",
        "UiPath.ConnectionClient": "1.0.0-20210921.1",
        "UiPath.Platform": "21.10.0"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.51.0.2291",
        "Google.Apis.Gmail.v1": "1.51.0.2251",
        "Google.Apis.PeopleService.v1": "1.51.0.2301",
        "MailKit": "2.10.0",
        "Microsoft.Extensions.FileSystemGlobbing": "5.0.0",
        "Microsoft.Graph": "3.32.0",
        "Microsoft.Identity.Client": "4.32.0",
        "Newtonsoft.Json": "13.0.1",
        "System.Configuration.ConfigurationManager": "5.0.0",
        "System.Data.DataSetExtensions": "4.6.0-preview3.19128.7",
        "System.Net.Http": "4.3.4",
        "System.Security.Cryptography.ProtectedData": "5.0.0",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.3",
        "UiPath.ConnectionClient": "1.0.0-20210921.1",
        "UiPath.Platform": "21.10.0"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "766c084e3fa8bab6b69dc9175796c3b1da0115c0a0a7d4a9f2949161ddc3405d"
  },
  "UiPath.Mail.Activities/1.20.3": {
    "Legacy": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.55.0.2554",
        "Google.Apis.Gmail.v1": "1.55.0.2510",
        "Google.Apis.PeopleService.v1": "1.55.0.2567",
        "HtmlAgilityPack": "1.11.38",
        "MailKit": "3.1.1",
        "Microsoft.Exchange.WebServices": "2.2.0",
        "Microsoft.Extensions.FileSystemGlobbing": "5.0.0",
        "Microsoft.Identity.Client.Desktop": "4.35.1",
        "Newtonsoft.Json": "13.0.1",
        "System.ComponentModel.Annotations": "5.0.0",
        "System.IdentityModel.Tokens.Jwt": "6.12.2",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ConnectionClient": "1.4.3-20221214.2",
        "UiPath.Platform": "23.4.1",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.55.0.2554",
        "Google.Apis.Gmail.v1": "1.55.0.2510",
        "Google.Apis.PeopleService.v1": "1.55.0.2567",
        "HtmlAgilityPack": "1.11.38",
        "MailKit": "3.1.1",
        "Microsoft.Extensions.FileSystemGlobbing": "5.0.0",
        "Microsoft.Graph": "4.11.0",
        "Newtonsoft.Json": "13.0.1",
        "System.ComponentModel.Annotations": "5.0.0",
        "System.Configuration.ConfigurationManager": "5.0.0",
        "System.Data.DataSetExtensions": "4.6.0-preview3.19128.7",
        "System.IdentityModel.Tokens.Jwt": "6.12.2",
        "System.Net.Http": "4.3.4",
        "System.Security.Cryptography.ProtectedData": "5.0.0",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ConnectionClient": "1.4.3-20221214.2",
        "UiPath.Platform": "23.4.1",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "e99c8292a83a4e361be178733d493cda20e2516fe45b9fc691d2fd091e016a12"
  },
  "UiPath.Mail.Activities/1.21.1": {
    "Legacy": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.55.0.2554",
        "Google.Apis.Gmail.v1": "1.55.0.2510",
        "Google.Apis.PeopleService.v1": "1.55.0.2567",
        "HtmlAgilityPack": "1.11.38",
        "MailKit": "3.1.1",
        "Microsoft.Exchange.WebServices": "2.2.0",
        "Microsoft.Extensions.FileSystemGlobbing": "5.0.0",
        "Microsoft.Identity.Client.Desktop": "4.35.1",
        "Newtonsoft.Json": "13.0.1",
        "System.ComponentModel.Annotations": "5.0.0",
        "System.IdentityModel.Tokens.Jwt": "6.12.2",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ConnectionClient": "1.4.6",
        "UiPath.Platform": "23.4.1",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.55.0.2554",
        "Google.Apis.Gmail.v1": "1.55.0.2510",
        "Google.Apis.PeopleService.v1": "1.55.0.2567",
        "HtmlAgilityPack": "1.11.38",
        "MailKit": "3.1.1",
        "Microsoft.Extensions.FileSystemGlobbing": "5.0.0",
        "Microsoft.Graph": "4.11.0",
        "Newtonsoft.Json": "13.0.1",
        "System.ComponentModel.Annotations": "5.0.0",
        "System.Configuration.ConfigurationManager": "5.0.0",
        "System.Data.DataSetExtensions": "4.6.0-preview3.19128.7",
        "System.IdentityModel.Tokens.Jwt": "6.12.2",
        "System.Net.Http": "4.3.4",
        "System.Security.Cryptography.ProtectedData": "5.0.0",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ConnectionClient": "1.4.6",
        "UiPath.Platform": "23.4.1",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "77bc9beae56cb863e94ac3f2ef5181711567a9334e3bcbc3fdf987390611d564"
  },
  "UiPath.Mail.Activities/1.24.2": {
    "Legacy": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.55.0.2554",
        "Google.Apis.Gmail.v1": "1.55.0.2510",
        "Google.Apis.PeopleService.v1": "1.55.0.2567",
        "HtmlAgilityPack": "1.11.38",
        "MailKit": "4.7.1.1",
        "Microsoft.Exchange.WebServices": "2.2.0",
        "Microsoft.Extensions.FileSystemGlobbing": "6.0.0",
        "Microsoft.Identity.Client.Desktop": "4.35.1",
        "Newtonsoft.Json": "13.0.1",
        "System.ComponentModel.Annotations": "5.0.0",
        "System.IdentityModel.Tokens.Jwt": "6.34.0",
        "System.Linq.Async.Queryable": "5.0.0",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ConnectionClient": "2.0.4",
        "UiPath.OfficeLibs": "1.0.0",
        "UiPath.Platform": "24.11.1",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Google.Apis.Calendar.v3": "1.55.0.2554",
        "Google.Apis.Gmail.v1": "1.55.0.2510",
        "Google.Apis.PeopleService.v1": "1.55.0.2567",
        "HtmlAgilityPack": "1.11.38",
        "MailKit": "4.7.1.1",
        "Microsoft.Extensions.FileSystemGlobbing": "6.0.0",
        "Microsoft.Graph": "4.11.0",
        "Newtonsoft.Json": "13.0.1",
        "System.Activities.ViewModels": "1.0.0-20240905.3",
        "System.ComponentModel.Annotations": "5.0.0",
        "System.Configuration.ConfigurationManager": "6.0.0",
        "System.Data.DataSetExtensions": "4.6.0-preview3.19128.7",
        "System.IdentityModel.Tokens.Jwt": "6.34.0",
        "System.Linq.Async.Queryable": "5.0.0",
        "System.Net.Http": "4.3.4",
        "System.Security.Cryptography.ProtectedData": "6.0.0",
        "System.ValueTuple": "4.5.0",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.CodedWorkflows": "24.10.0",
        "UiPath.ConnectionClient": "2.0.4",
        "UiPath.OfficeLibs": "1.0.0",
        "UiPath.Platform": "24.11.1",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "64ce8371c98a246429537324f39106dddf3e738ce1be54a9ba4b68979f1ab857"
  },
  "UiPath.System.Activities/21.10.3": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "Newtonsoft.Json": "11.0.2",
        "SharpZipLib": "1.2.0",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.PowerShell.SDK": "7.1.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "SharpZipLib": "1.2.0",
        "System.Management.Automation": "7.1.0",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "23c8d5828909c1c8036bae98c07cf55cd3b8b371a75f17afd538f8d488bbf974"
  },
  "UiPath.System.Activities/21.10.6": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "Newtonsoft.Json": "11.0.2",
        "SharpZipLib": "1.2.0",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.PowerShell.SDK": "7.1.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "SharpZipLib": "1.2.0",
        "System.Management.Automation": "7.1.0",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "4220bf5407a04fae1443ec7858aefe59a94b4dd7bf35a78cb3e17de9813a0b01"
  },
  "UiPath.System.Activities/22.10.4": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "Newtonsoft.Json": "13.0.1",
        "SharpZipLib": "1.3.3",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.PowerShell.SDK": "7.1.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "SharpZipLib": "1.3.3",
        "System.Activities.ViewModels": "1.0.0-20220715.4",
        "System.Management.Automation": "7.1.0",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "095bf480867e82f07adf16fec54ecd66e1bb9a56e69a898319a53ef022650131"
  },
  "UiPath.System.Activities/22.10.8": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "Newtonsoft.Json": "13.0.1",
        "SharpZipLib": "1.3.3",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "3.8.0",
        "Microsoft.CodeAnalysis.Common": "3.8.0",
        "Microsoft.CodeAnalysis.VisualBasic": "3.8.0",
        "Microsoft.PowerShell.SDK": "7.1.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "SharpZipLib": "1.3.3",
        "System.Activities.ViewModels": "1.0.0-20220715.4",
        "System.Management.Automation": "7.1.0",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "7c480eb7dc536b2d815684195a39a1664dec4cfec7f76637979d5430f585aa40"
  },
  "UiPath.System.Activities/23.10.2": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.0.1",
        "Microsoft.CodeAnalysis.Common": "4.0.1",
        "Microsoft.CodeAnalysis.VisualBasic": "4.0.1",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "MimeTypes": "2.4.1",
        "Newtonsoft.Json": "13.0.1",
        "SharpZipLib": "1.3.3",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "23.10.0",
        "UiPath.System.Activities.Runtime": "23.10.2",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.Common": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.VisualBasic": "4.5.0-2.22527.10",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "MimeTypes": "2.4.1",
        "SharpZipLib": "1.3.3",
        "System.Activities.ViewModels": "1.0.0-20230906.1",
        "System.Management.Automation": "7.1.0",
        "UiPath.CodedWorkflows": "23.10.0",
        "UiPath.Platform": "23.10.0",
        "UiPath.System.Activities.Runtime": "23.10.2",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "f7a28da0a027e33e467e3588501bcece0a48735b2c9ce0d2f3b75a07f3403096"
  },
  "UiPath.System.Activities/23.10.6": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.0.1",
        "Microsoft.CodeAnalysis.Common": "4.0.1",
        "Microsoft.CodeAnalysis.VisualBasic": "4.0.1",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "MimeTypes": "2.4.1",
        "Newtonsoft.Json": "13.0.1",
        "SharpZipLib": "1.3.3",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "23.10.0",
        "UiPath.System.Activities.Runtime": "23.10.6",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.Common": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.VisualBasic": "4.5.0-2.22527.10",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.VisualBasic": "10.3.0",
        "MimeTypes": "2.4.1",
        "SharpZipLib": "1.3.3",
        "System.Activities.ViewModels": "1.0.0-20230906.1",
        "System.Management.Automation": "7.1.0",
        "UiPath.CodedWorkflows": "23.10.3",
        "UiPath.Platform": "23.10.0",
        "UiPath.System.Activities.Runtime": "23.10.6",
        "UiPath.Telemetry.Client": "1.6.69"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "f6eda6736c0ec03899b6d7ad128d2f0cf21cf8af0dc5dc5643b10f56ffda1873"
  },
  "UiPath.System.Activities/24.10.4": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.0.1",
        "Microsoft.CodeAnalysis.Common": "4.0.1",
        "Microsoft.CodeAnalysis.VisualBasic": "4.0.1",
        "Microsoft.Management.Infrastructure": "3.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.24",
        "Microsoft.VisualBasic": "10.3.0",
        "Newtonsoft.Json": "13.0.1",
        "SharpZipLib": "1.3.3",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "24.10.3",
        "UiPath.System.Activities.Runtime": "24.10.4",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.0",
        "Microsoft.AspNetCore.SignalR.Client": "3.1.6",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.Common": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.VisualBasic": "4.5.0-2.22527.10",
        "Microsoft.Management.Infrastructure": "3.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.24",
        "Microsoft.VisualBasic": "10.3.0",
        "SharpZipLib": "1.3.3",
        "System.Activities.ViewModels": "1.0.0-20240418.6",
        "System.Management.Automation": "7.2.15",
        "UiPath.CodedWorkflows": "24.10.0",
        "UiPath.Platform": "24.10.3",
        "UiPath.System.Activities.Runtime": "24.10.4",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "4a187147e8b99111a66be6258a89b95e378f25c3e1a29b348176b38852df8795"
  },
  "UiPath.System.Activities/24.10.7": {
    "Legacy": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.3",
        "Microsoft.AspNetCore.SignalR.Client": "6.0.36",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.0.1",
        "Microsoft.CodeAnalysis.Common": "4.0.1",
        "Microsoft.CodeAnalysis.VisualBasic": "4.0.1",
        "Microsoft.Management.Infrastructure": "3.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.24",
        "Microsoft.VisualBasic": "10.3.0",
        "Newtonsoft.Json": "13.0.3",
        "SharpZipLib": "1.3.3",
        "System.Management.Automation": "6.1.7601.17515",
        "UiPath.Platform": "24.11.1",
        "UiPath.System.Activities.Runtime": "24.10.7",
        "UiPath.Telemetry.Client": "2.3.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "CsvHelper": "16.0.0",
        "Microsoft.AspNet.SignalR.Client": "2.4.3",
        "Microsoft.AspNetCore.SignalR.Client": "6.0.36",
        "Microsoft.CSharp": "4.7.0",
        "Microsoft.CodeAnalysis.CSharp": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.Common": "4.5.0-2.22527.10",
        "Microsoft.CodeAnalysis.VisualBasic": "4.5.0-2.22527.10",
        "Microsoft.Management.Infrastructure": "3.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.24",
        "Microsoft.VisualBasic": "10.3.0",
        "SharpZipLib": "1.3.3",
        "System.Activities.ViewModels": "1.0.0-20240905.3",
        "System.Management.Automation": "7.2.24",
        "UiPath.CodedWorkflows": "24.10.0",
        "UiPath.Platform": "24.11.1",
        "UiPath.System.Activities.Runtime": "24.10.7",
        "UiPath.Telemetry.Client": "2.3.3",
        "net.adamec.lib.common.dmn.engine": "1.1.1"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "11c77efb3957269d99696b21c45c0e4bca80d198deebfcea284f6d5ed50b9a80"
  },
  "UiPath.Testing.Activities/1.4.4": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Microsoft.Xaml.Behaviors.Wpf": "1.1.3",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "3bd6b873ecfcfa0fd72c6705519e80c2034ba4a312723e5bd64f3c497a2ff742"
  },
  "UiPath.Testing.Activities/1.4.6": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "864ff6d84508085932c4fe2507f2c62b43ca6e2dd4fcae68bc553e0bea25fda4"
  },
  "UiPath.Testing.Activities/22.10.1": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "d6f59324c7477a7e6d59a8ba9d8bc58cffa3987018de1941994e686757033871"
  },
  "UiPath.Testing.Activities/22.10.4": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "f3da990d2ae9ffec1b306fd39e489e015a944a30d445c792c1b9a364080fe938"
  },
  "UiPath.Testing.Activities/23.10.0": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "23.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Activities.ViewModels": "1.0.0-20230906.1",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.CodedWorkflows": "23.10.0",
        "UiPath.Platform": "23.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "2141874258fc343445ce9ca1a5a538be4d13bf0986acd1169b81b65af8155b9d"
  },
  "UiPath.Testing.Activities/23.10.1": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "23.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Activities.ViewModels": "1.0.0-20230906.1",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.CodedWorkflows": "23.10.4",
        "UiPath.Platform": "23.4.0",
        "UiPath.Telemetry.Client": "1.5.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "3aa20954459a7fdb9edbc56798467ee4a6fa42744f12e47088450d4b3e4c7f6e"
  },
  "UiPath.Testing.Activities/24.10.1": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "23.4.0",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "Microsoft.Rest.ClientRuntime": "2.3.21",
        "Newtonsoft.Json": "13.0.1",
        "System.Activities.ViewModels": "1.0.0-20240418.6",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.CodedWorkflows": "24.10.0",
        "UiPath.Platform": "23.4.0",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "dbb534d22874a934e4c51d90d80d14c5b2ab294f641b0f9da5a77d83eaa744d4"
  },
  "UiPath.Testing.Activities/24.10.4": {
    "Legacy": {
      "requires": {
        "AutoMapper": "9.0.0",
        "BitMiracle.Docotic.Pdf": "7.5.11645",
        "DiffMatchPatch": "1.0.3",
        "Microsoft.Rest.ClientRuntime": "2.3.24",
        "Newtonsoft.Json": "13.0.1",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.Platform": "24.11.1",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "AutoMapper": "9.0.0",
        "BitMiracle.Docotic.Pdf": "7.5.11645",
        "DiffMatchPatch": "1.0.3",
        "Microsoft.Rest.ClientRuntime": "2.3.24",
        "Newtonsoft.Json": "13.0.1",
        "System.Activities.ViewModels": "1.0.0-20240905.3",
        "System.IO.Abstractions": "3.0.10",
        "System.Runtime.Caching": "5.0.0",
        "System.Threading.Tasks.Extensions": "4.5.4",
        "UiPath.CodedWorkflows": "24.10.1",
        "UiPath.Platform": "24.11.1",
        "UiPath.Telemetry.Client": "2.1.3"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "a0443bf530b133cb993cd3dc3a239f8e59cc33b5d73f9e6fb4485e33010ef936"
  },
  "UiPath.UIAutomation.Activities/21.10.4": {
    "Legacy": {
      "requires": {
        "Newtonsoft.Json": "11.0.2",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[21.10.32.57908]",
        "UiPath.Activities.RuntimeGovernance": "1.1.3",
        "UiPath.ImageProcessing": "21.10.2",
        "UiPath.OCR.Activities": "3.3.2",
        "UiPath.OCR.Contracts": "2.9.1",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.1.4"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Newtonsoft.Json": "11.0.2",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[21.10.32.57908]",
        "UiPath.Activities.RuntimeGovernance": "1.1.3",
        "UiPath.ImageProcessing": "21.10.2",
        "UiPath.OCR.Activities": "3.3.2",
        "UiPath.OCR.Contracts": "2.9.1",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.1.4"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "2c0944ccddab99d25ea1d9d183d550a0ad1ab428b75b40891a7d927ea56c7022"
  },
  "UiPath.UIAutomation.Activities/21.10.8": {
    "Legacy": {
      "requires": {
        "Newtonsoft.Json": "11.0.2",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[21.10.49.13436]",
        "UiPath.Activities.RuntimeGovernance": "1.1.3",
        "UiPath.ImageProcessing": "21.10.3",
        "UiPath.OCR.Activities": "3.3.2",
        "UiPath.OCR.Contracts": "2.9.1",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.1.4"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Newtonsoft.Json": "11.0.2",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[21.10.49.13436]",
        "UiPath.Activities.RuntimeGovernance": "1.1.3",
        "UiPath.ImageProcessing": "21.10.3",
        "UiPath.OCR.Activities": "3.3.2",
        "UiPath.OCR.Contracts": "2.9.1",
        "UiPath.Platform": "21.10.0",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.1.4"
      },
      "tfm": "net5.0-windows7.0"
    },
    "nuspecSha256": "7230187be20e092df2fab34ec173c694a1b85f72c1ea9f06727bee56aab86793"
  },
  "UiPath.UIAutomation.Activities/22.10.11": {
    "Legacy": {
      "requires": {
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[22.10.136.43035]",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ImageProcessing": "22.4.1",
        "UiPath.OCR.Activities": "3.11.1",
        "UiPath.OCR.Contracts": "2.13.0",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.6.2"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[22.10.136.43035]",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ImageProcessing": "22.4.1",
        "UiPath.OCR.Activities": "3.11.1",
        "UiPath.OCR.Contracts": "2.13.0",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.6.2"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "8f6094dee1dfa0fe8f4a1a7249e11b2defaace30df591f2653ffa441bb7739d3"
  },
  "UiPath.UIAutomation.Activities/22.10.4": {
    "Legacy": {
      "requires": {
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[22.10.49.23]",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ImageProcessing": "22.4.1",
        "UiPath.OCR.Activities": "3.11.0",
        "UiPath.OCR.Contracts": "2.13.0",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.6.0"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "Newtonsoft.Json": "13.0.1",
        "System.IO.Abstractions": "3.0.10",
        "UiPath": "[22.10.49.23]",
        "UiPath.Activities.RuntimeGovernance": "1.1.6",
        "UiPath.ImageProcessing": "22.4.1",
        "UiPath.OCR.Activities": "3.11.0",
        "UiPath.OCR.Contracts": "2.13.0",
        "UiPath.Platform": "22.10.2",
        "UiPath.Telemetry.Client": "1.5.3",
        "UiPath.Vision": "3.6.0"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "c4c94e30063c8171d561f57ef209a737d5b84ca279556a2663135af34e188deb"
  },
  "UiPath.UIAutomation.Activities/23.10.17": {
    "Legacy": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[23.10.17]"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[23.10.17]"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "d0dc8c8873dc1fe80df761b6baad6550254b2b24c388314c68a39e4e43e52bf7"
  },
  "UiPath.UIAutomation.Activities/23.10.3": {
    "Legacy": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[23.10.3]"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[23.10.3]"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "ae786b6d2b8347a0ecd42c499ac3ccc1cd8947239d6251592402769a4ba8d68a"
  },
  "UiPath.UIAutomation.Activities/24.10.12": {
    "Legacy": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[24.10.12]"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "UiPath.UIAutomation.Activities.Design.RecoveryPanel": "[24.10.12]",
        "UiPath.UIAutomation.Activities.Runtime": "[24.10.12]"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "47537a7c924eb8029e12c43060f4f12b6cfadc7d2442e0d16d8119e7a434b10f"
  },
  "UiPath.UIAutomation.Activities/24.10.3": {
    "Legacy": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[24.10.3]"
      },
      "tfm": ".NETFramework4.6.1"
    },
    "Windows": {
      "requires": {
        "UiPath.UIAutomation.Activities.Runtime": "[24.10.3]"
      },
      "tfm": "net6.0-windows7.0"
    },
    "nuspecSha256": "7158611b7e1ea75bcffb9f36d1ac1b7c3f4ee03d5bedb5805d17299a92bd9423"
  }
};
