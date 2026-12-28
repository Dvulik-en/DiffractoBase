using System.Globalization;
using ClosedXML.Excel;
using DiffractoBase.Api.Entities;

namespace DiffractoBase.Api.Services;

public class ExportService
{
    public byte[] ExportDevicesToXlsx(IEnumerable<Device> devices)
    {
        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add("Приборы");

        var headers = new[]
        {
            "Серийный номер", "Модель", "Номер ордера", "УоП",
            "Дата СГП", "Статус", "Покупатель", "Грузополучатель",
            "Аксессуары", "Доп. комплектация", "Связанные заказы", "Комментарии", "Доп. требования", "Обновлено"
        };

        for (var i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#E4ECE7");
            cell.Style.Border.BottomBorder = XLBorderStyleValues.Thin;
        }

        var row = 2;
        foreach (var d in devices)
        {
            ws.Cell(row, 1).Value = d.SerialNumber;
            ws.Cell(row, 2).Value = d.Model?.Name ?? "";
            ws.Cell(row, 3).Value = d.OrderNumber ?? "";
            ws.Cell(row, 4).Value = d.Uop?.Name ?? "";
            ws.Cell(row, 5).Value = d.SgpDate?.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture) ?? "";
            ws.Cell(row, 6).Value = d.Status?.Name ?? "";
            ws.Cell(row, 7).Value = d.Customer?.Name ?? "";
            ws.Cell(row, 8).Value = d.Receiver?.Name ?? "";
            ws.Cell(row, 9).Value = string.Join(", ", d.DeviceAccessories.Select(a => a.Accessory.Name));
            ws.Cell(row, 10).Value = d.ExtraEquipment ?? "";
            ws.Cell(row, 11).Value = string.Join(", ", d.DeviceOrders.Select(o => o.Order.Number));
            ws.Cell(row, 12).Value = d.Comments ?? "";
            ws.Cell(row, 13).Value = d.ExtraRequirements ?? "";
            ws.Cell(row, 14).Value = d.UpdatedAtUtc.ToString("dd.MM.yyyy HH:mm", CultureInfo.InvariantCulture);
            row++;
        }

        ws.Columns().AdjustToContents(1, 50);
        ws.SheetView.FreezeRows(1);

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }
}
