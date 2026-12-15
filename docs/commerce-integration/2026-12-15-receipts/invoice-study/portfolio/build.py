"""Generate the private 13-week exercise. No account, external service or ledger.

Use the reviewed JavaScript tier module as the sole tariff source.
Workbook formulas are visible, ordinary spreadsheet functions. Every dynamic
result also has a cached value for readers without a calculation engine.
"""
from argparse import ArgumentParser
from datetime import date, datetime
from pathlib import Path
import json
import subprocess

import xlsxwriter
from xlsxwriter.utility import xl_col_to_name
from labels import AR, DE, EN, FR, NL

ROOT = Path(__file__).resolve().parents[5]
LANGUAGES = {"NL": NL, "DE": DE, "FR": FR, "EN": EN, "AR": AR}
NAVY = "#10294B"
COBALT = "#1E4BA4"
TEAL = "#00665C"
GOLD = "#FFD556"
ICE = "#E8F3FF"
PEARL = "#F2F6FB"
MINT = "#DBF6EF"
PINK = "#FFE1E3"
WINE = "#8E1B31"
PAPER = "#FFFFFF"
MONEY = '"€" #,##0.00;[Red]("€" #,##0.00);"€" 0.00'
UNIT = '"€" 0.0000'
INTEGER = '#,##0'
DATE = 'dd-mm-yyyy'
FIRST = date(2026, 9, 7)
SERIAL = (FIRST - date(1899, 12, 30)).days
# Stores do not stand for actual companies. Mapping zero excludes an outlet.
MAPPING = (1, 2, 3, 4, 5, 6)
ORIGINALS = [
    [6, 8, 20, 125, 250, 1000],
    [8, 9, 25, 126, 251, 1001],
    [10, 5, 26, 120, 241, 988],
    [11, 3, 28, 99, 210, 901],
    [9, 7, 33, 118, 230, 1024],
    [13, 9, 40, 142, 246, 975],
    [4, 11, 36, 124, 220, 1003],
    [15, 6, 40, 110, 233, 1082],
    [9, 4, 22, 107, 241, 1019],
    [8, 2, 32, 132, 248, 1137],
    [6, 7, 44, 143, 254, 1172],
    [11, 3, 45, 154, 261, 1200],
    [7, 8, 42, 155, 271, 1180],
]
EXTRA = [[(n + 5) // 10 for n in week] for week in ORIGINALS]
# EUR ten-thousandths per processing event and EUR cents per week.
COSTS = (100, 100, 100, 0)


def quote():
    js = """
      import { invoiceScale, previewInvoiceTiers } from './packages/markets/invoice-tiers.mjs';
      const counts = JSON.parse(process.argv[1]);
      console.log(JSON.stringify({ scale: invoiceScale,
        sample: previewInvoiceTiers(1001),
        fees: counts.map(x=>x.map(n=>previewInvoiceTiers(n))) }));
    """
    raw = subprocess.check_output([
        "node", "--import", "./scripts/foundation/no-external-network.mjs",
        "--input-type=module", "-e", js, json.dumps(ORIGINALS)
    ], cwd=ROOT, text=True)
    data = json.loads(raw)
    if len(data["scale"]) != 6 or data["scale"][-1]["through"] is not None:
        raise ValueError("Review layout if the number of bands changes.")
    return data


def prepare(wb, locale, txt):
    rtl = locale == "AR"
    styles = {}
    font = "Noto Sans Arabic" if rtl else "Calibri"

    def fmt(fill=PAPER, ink=NAVY, *, size=11, bold=False, align="center",
            wrap=False, num=None, edit=False):
        key = (fill, ink, size, bold, align, wrap, num, edit)
        if key not in styles:
            options = {"font_name": font, "font_size": size, "font_color": ink,
                       "bold": bold, "valign": "vcenter", "align": align,
                       "bg_color": fill, "text_wrap": wrap, "locked": not edit}
            if num:
                options["num_format"] = num
                if rtl:
                    options["reading_order"] = 1
            if align != "center":
                options.update(indent=1, reading_order=2 if rtl else 1)
            if edit:
                options.update(bottom=1, bottom_color="#7DB3E3")
            styles[key] = wb.add_format(options)
        return styles[key]

    edge = "right" if rtl else "left"
    heading = fmt(NAVY, PAPER, bold=True, align=edge, size=17)
    kicker = fmt(NAVY, GOLD, bold=True, align=edge, size=10)
    legend = fmt(COBALT, PAPER, bold=True, align=edge, size=11, wrap=True)
    note = fmt(PEARL, NAVY, align=edge, size=10, wrap=True)
    col = fmt(NAVY, PAPER, size=10, bold=True, wrap=True)
    warning = wb.add_format({"bg_color": PINK, "font_color": WINE, "bold": True})
    alert = wb.add_format({"bg_color": "#FFE9AA", "font_color": "#714000", "bold": True})
    valid = fmt(MINT, TEAL, bold=True, num='[=1]"OK";[=0]"!";General')
    tabs = [wb.add_worksheet(s) for s in txt["tabs"]]
    widths = ([17, 15, 15, 14, 17, 21, 23, 12], [21, 19, 16, 15, 18, 19],
              [18, 14, 14, 14, 14, 14, 14, 11], [14, 10, 10, 10, 10, 10] + [8] * 5 + [14, 18, 19, 10])
    for i, sheet in enumerate(tabs):
        if rtl:
            sheet.right_to_left()
        sheet.hide_gridlines(2)
        sheet.set_zoom(90 if i != 3 else 78)
        sheet.set_tab_color([TEAL, COBALT, "#348ED4", NAVY][i])
        sheet.set_paper(9)
        sheet.set_margins(0.28, 0.28, 0.34, 0.5)
        sheet.center_horizontally()
        sheet.set_footer("&L&B BORVAT&C" + txt["footer"] + "&R&P  /  &N", {"margin": 0.2})
        height = [33, 27, 39, 82][i]
        for r in range(height):
            sheet.set_row(r, 18 if i == 3 else 23)
        for c, width in enumerate(widths[i]):
            sheet.set_column(c, c, width)
        last = len(widths[i]) - 1
        sheet.set_row(0, 25)
        sheet.set_row(1, 43)
        sheet.merge_range(0, 0, 0, last, "BORVAT     /     " + txt["top"], kicker)
        sheet.merge_range(1, 0, 1, last, txt["titles"][i], heading)
        sheet.print_area(0, 0, height-1, last)
        if i != 3:
            sheet.fit_to_pages(1, 1)
        else:
            sheet.set_landscape()
            sheet.repeat_rows(0, 3)
            sheet.fit_to_pages(1, 0)
            sheet.set_h_pagebreaks([30, 56])
        # Protection is for accidental edits only. There is no password.
        sheet.protect("", {"select_locked_cells": True, "select_unlocked_cells": True})

    report, rate, vol, detail = tabs
    R, T, V, D = ("'" + n + "'!" for n in txt["tabs"])
    active = R + "$H$4"
    report.freeze_panes(9, 1)
    vol.freeze_panes(7, 1)
    detail.freeze_panes(4, 3)

    def bar(sheet, row, last, text, height=28, style=legend):
        sheet.set_row(row - 1, height)
        sheet.merge_range(f"A{row}:{last}{row}", text, style)

    def labels(sheet, row, titles):
        sheet.set_row(row - 1, 33)
        sheet.write_row(row - 1, 0, titles, col)

    def status(sheet, cell, formula):
        sheet.write_formula(cell, f"=IFERROR(--AND({formula}),0)", valid, 1)
        sheet.conditional_format(cell, {"type": "cell", "criteria": "==",
                                        "value": 0, "format": warning})

    def result(sheet, cell, formula, style, value):
        sheet.write_formula(cell, f'=IF({active}=1,{formula},"")', style, value)

    def input_style(number):
        # A pasted invalid 7.15 should still be distinguishable from 7.
        display = "General" if number in (INTEGER, "0") else number
        return fmt(ICE, "#103F92", num=display, bold=True, edit=True)

    bad_precision = wb.add_format({"bg_color": PINK, "font_color": WINE,
                                   "bold": True, "num_format": "0.00######"})
    def error(sheet, area, test):
        sheet.conditional_format(area, {"type": "formula", "criteria": f"=IFERROR(NOT(AND({test})),TRUE)",
                                        "format": bad_precision if area in ("B6", "B7", "B8", "B9") else warning})

    return (tabs, (R, T, V, D), fmt, bar, labels, status, result, input_style, error,
            note, col, warning, alert, edge)


def create(destination, locale, txt, q):
    with xlsxwriter.Workbook(destination, {"strings_to_urls": False, "strings_to_formulas": False}) as wb:
        wb.set_properties({"title": txt["titles"][0], "author": "BORVAT",
                           "subject": txt["footer"], "created": datetime(2026, 12, 15)})
        ((report, rate, vol, detail), (R, T, V, D), fmt, bar, labels, status, result, input_style,
         error, note, col, warning, alert, edge) = prepare(wb, locale, txt)
        # Rates and constraints. Input precision is checked again by formulas after paste.
        bar(rate, 3, "F", txt["note"], 37, note)
        bar(rate, 5, "F", txt["rateTitle"])
        tests = []
        values = [COSTS[0]/10000, COSTS[1]/10000, COSTS[2]/100, COSTS[3]/100, SERIAL]
        for j, value in enumerate(values):
            r = j + 6
            ref = f"B{r}"
            rate.set_row(r - 1, 45)
            rate.write(f"A{r}", txt["rates"][j], fmt(PEARL, bold=True, size=10, wrap=True))
            rate.write_number(ref, value, input_style([UNIT, UNIT, MONEY, MONEY, DATE][j]))
            rate.merge_range(f"C{r}:F{r}", txt["descriptions"][j], note)
            if j < 4:
                places, ceiling = (4, 5) if j < 2 else (2, 100000)
                condition = f"ISNUMBER({ref}),{ref}>=0,{ref}<={ceiling},{ref}=ROUND({ref},{places})"
            else:
                condition = (f"ISNUMBER({ref}),{ref}=INT({ref}),{ref}>=DATE(2001,1,1),"
                             f"{ref}<=DATE(2099,12,31),WEEKDAY({ref},2)=1")
            rate.data_validation(ref, {"validate": "custom", "value": f"=AND({condition})",
                                       "ignore_blank": False})
            error(rate, ref, condition)
            tests.append(condition)
        rate.merge_range("C12:F12", txt["status"], note)
        status(rate, "B12", ",".join(tests))
        bar(rate, 14, "F", txt["tierTitle"], 40)
        labels(rate, 15, txt["tiers"])
        acc = 0
        for r, tier in enumerate(q["sample"]["rows"], 16):
            shade = PEARL if r % 2 == 0 else PAPER
            normal = fmt(shade, num=INTEGER)
            rate.set_row(r-1, 28)
            rate.write_row(r-1, 0, [tier["from"], tier["through"] or txt["unlimited"], tier["rateCents"]], normal)
            limit = f"MIN(1001,B{r})" if tier["through"] else "1001"
            rate.write_formula(f"D{r}", f"=MAX(0,{limit}-A{r}+1)", normal, tier["count"])
            rate.write_formula(f"E{r}", f"=D{r}*C{r}/100", fmt(shade, num=MONEY), tier["amountCents"]/100)
            acc += tier["amountCents"]
            rate.write_formula(f"F{r}", f"=ROUND(SUM(E16:E{r}),2)", fmt(MINT, TEAL, num=MONEY, bold=True), acc/100)
        bar(rate, 23, "F", txt["round"], 60, note)
        bar(rate, 25, "F", txt["risk"], 79, note)
        bar(rate, 27, "F", txt["limits"], 41, note)

        # The same ownership map drives originals and charge-free events.
        bar(vol, 3, "H", txt["type"], 31, note)
        bar(vol, 4, "H", txt["map"], 43, note)
        labels(vol, 6, [txt["company"]] + [f'{txt["shop"]} {i}' for i in range(1, 7)] + [txt["status"]])
        vol.write("A7", txt["company"], col)
        vol.write_row("B7", MAPPING, input_style("0"))
        bar(vol, 8, "H", txt["originalTitle"], 31)
        bar(vol, 24, "H", txt["extraTitle"], 31)
        for start, end, cap in ((7, 7, 6), (9, 21, 100000), (25, 37, 100000)):
            area = f"B{start}:G{end}"
            vol.data_validation(area, {"validate": "integer", "criteria": "between",
                                       "minimum": 0, "maximum": cap, "ignore_blank": False})
            first = f"B{start}"
            error(vol, area, f"ISNUMBER({first}),{first}>=0,{first}<={cap},{first}=INT({first})")
            for r in range(start, end+1):
                cells = f"B{r}:G{r}"
                integers = ",".join(f"{c}{r}=INT({c}{r})" for c in "BCDEFG")
                status(vol, f"H{r}", f"COUNT({cells})=6,MIN({cells})>=0,MAX({cells})<={cap},{integers}")
        for first, data in ((9, ORIGINALS), (25, EXTRA)):
            for i, numbers in enumerate(data):
                r = first + i
                vol.write_formula(f"A{r}", f'=IF({T}$B$12=1,{T}$B$10+{7*i},"")',
                                  fmt(PEARL, num=DATE), SERIAL+i*7)
                vol.write_row(f"B{r}", numbers, input_style(INTEGER))
            total = first + 13
            vol.write(f"A{total}", txt["total"], col)
            for i, c in enumerate("BCDEFG"):
                result(vol, f"{c}{total}", f"SUM({c}{first}:{c}{total-1})",
                       fmt(MINT, TEAL, num=INTEGER, bold=True), sum(x[i] for x in data))
        status(vol, "H39", "SUM(H7,H9:H21,H25:H37)=27")
        vol.merge_range("A39:G39", txt["status"], note)
        # An enrolled company can have no originals. An unassigned number
        # contributes no fee or fixed cost. Avoid rounding per document.
        bar(detail, 3, "O", txt["detailNote"], 35, note)
        unit = "سنت" if locale == "AR" else "ct"
        prices = [f'{t["rateCents"]} {unit}' for t in q["scale"][1:]]
        labels(detail, 4, list(txt["details"][:6]) + prices + list(txt["details"][6:]))
        totals = [[0] * 7 for _ in range(13)]
        for company in range(1, 7):
            for i, original_counts in enumerate(ORIGINALS):
                r = 5 + (company-1)*13 + i
                n, extra = original_counts[company-1], EXTRA[i][company-1]
                estimate = q["fees"][i][company-1]
                fee = estimate["feeCents"]
                variable = n*COSTS[0]+extra*COSTS[1]
                cost = (variable+50)//100 + COSTS[2]
                risk = int(n > 0 and variable >= n*q["scale"][-1]["rateCents"]*100)
                free = estimate["rows"][0]["count"]
                values = [n, extra, free, fee, cost, fee-cost, risk]
                totals[i] = [x+y for x, y in zip(totals[i], values)]
                shade = PAPER if company % 2 == 1 else PEARL
                date_style = fmt(shade, size=10, num=DATE)
                normal = fmt(shade, size=10, num=INTEGER)
                cash = fmt(shade, size=10, num=MONEY)
                result(detail, f"A{r}", f"{T}$B$10+{7*i}", date_style, SERIAL+i*7)
                detail.write_number(f"B{r}", company, fmt(COBALT, PAPER, bold=True, size=10))
                mapping = V+"$B$7:$G$7"
                result(detail, f"C{r}", f"COUNTIF({mapping},B{r})", normal, 1)
                for c, base, current in [("D", 9, n), ("E", 25, extra)]:
                    result(detail, f"{c}{r}", f"SUMIF({mapping},B{r},{V}B{base+i}:G{base+i})", normal, current)
                products = []
                for j, t in enumerate(estimate["rows"]):
                    c = xl_col_to_name(5+j)
                    high = f"MIN(D{r},{T}$B${16+j})" if t["through"] else f"D{r}"
                    count = f"MAX(0,{high}-{T}$A${16+j}+1)"
                    result(detail, f"{c}{r}", count, normal, t["count"])
                    products.append(f"{c}{r}*{T}$C${16+j}")
                amount = "+".join(products)
                result(detail, f"L{r}", f"({amount})/100", cash, fee/100)
                cents = f"D{r}*ROUND({T}$B$6*10000,0)+E{r}*ROUND({T}$B$7*10000,0)"
                price = f"(INT(({cents}+50)/100)+IF(C{r}>0,ROUND({T}$B$8*100,0),0))/100"
                result(detail, f"M{r}", price, cash, cost/100)
                result(detail, f"N{r}", f"ROUND(L{r}-M{r},2)", fmt(MINT, TEAL, bold=True, num=MONEY, size=10), (fee-cost)/100)
                result(detail, f"O{r}", f"--AND(D{r}>0,{cents}>=D{r}*{T}$C$21*100)", normal, risk)
        detail.conditional_format("O5:O82", {"type": "cell", "criteria": "==", "value": 1, "format": alert})
        detail.conditional_format("N5:N82", {"type": "cell", "criteria": "<", "value": 0, "format": warning})

        # All sheets depend on one readiness flag. No partial result on bad input.
        bar(report, 3, "H", txt["note"], 34, note)
        report.set_row(3, 37)
        status(report, "H4", f"{T}$B$12=1,{V}$H$39=1")
        flag = fmt(MINT, TEAL, align=edge, bold=True, wrap=True, size=10)
        report.merge_range("A4:G4", "", flag)
        report.write_formula("A4", f'=IF(H4=1,"{txt["good"]}","{txt["bad"]}")', flag, txt["good"])
        report.conditional_format("A4:G4", {"type": "formula", "criteria": "=$H$4=0", "format": warning})
        labels(report, 9, txt["columns"])
        for i, values in enumerate(totals):
            r = 10 + i
            shade = PAPER if i % 2 == 0 else PEARL
            result(report, f"A{r}", f"{T}$B$10+{7*i}", fmt(shade, num=DATE), SERIAL+i*7)
            values[4] += COSTS[3]
            values[5] -= COSTS[3]
            for j, (c, ref) in enumerate(zip("BCDEFGH", "DEFLMNO")):
                cells = ",".join(f"{D}{ref}{5+idx*13+i}" for idx in range(6))
                add = f"+{T}$B$9" if c == "F" else f"-{T}$B$9" if c == "G" else ""
                number = MONEY if c in "EFG" else INTEGER
                value = values[j]/100 if c in "EFG" else values[j]
                style = fmt(MINT, TEAL, num=number, bold=True) if c == "G" else fmt(shade, num=number)
                result(report, f"{c}{r}", f"ROUND(SUM({cells}){add},2)", style, value)
        report.write("A23", txt["total"], col)
        report.set_row(22, 32)
        sums = {}
        for j, c in enumerate("BCDEFGH"):
            amount = sum(row[j] for row in totals)
            sums[c] = amount/100 if c in "EFG" else amount
            style = fmt(NAVY, PAPER, bold=True, num=MONEY if c in "EFG" else INTEGER)
            result(report, f"{c}23", f"ROUND(SUM({c}10:{c}22),2)", style, sums[c])
        report.conditional_format("H10:H22", {"type": "formula", "criteria": "=AND(ISNUMBER(H10),H10>0)", "format": alert})
        report.conditional_format("G10:G22", {"type": "cell", "criteria": "<", "value": 0, "format": warning})
        report.set_row(5, 28)
        report.set_row(6, 43)
        for j, c in enumerate("EFGD"):
            a, b = xl_col_to_name(2*j), xl_col_to_name(2*j+1)
            shade = MINT if c == "G" else PEARL
            ink = TEAL if c == "G" else COBALT
            report.merge_range(f"{a}6:{b}6", txt["kpi"][j], fmt(shade, ink, bold=True, size=10))
            style = fmt(shade, ink, bold=True, size=16, num=INTEGER if c == "D" else MONEY)
            report.merge_range(f"{a}7:{b}7", "", style)
            result(report, f"{a}7", f"{c}23", style, sums[c])
        bar(report, 25, "H", txt["riskTitle"])
        bar(report, 26, "H", txt["risk"], 60, note)
        bar(report, 28, "H", txt["nextTitle"])
        for i, key in enumerate(("guide", "compare", "basis")):
            bar(report, 29+i, "H", txt[key], 35, note)
        bar(report, 33, "H", txt["limits"], 36, note)
        report.activate()
        return sums


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    args.out.mkdir(mode=0o700, parents=True, exist_ok=False)
    sample = quote()
    for lang, words in LANGUAGES.items():
        name = f"BORVAT-13W-{lang}.xlsx"
        print(name, create(args.out / name, lang, words, sample))
