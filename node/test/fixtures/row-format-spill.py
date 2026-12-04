#!/usr/bin/env python3
"""Build row-format-spill.xlsx, the workbook the row-format and spill checks read.

    python3 node/test/fixtures/row-format-spill.py [out.xlsx]

Each row isolates one rule of how Excel draws a sheet:
  1  a row format (navy fill, bold white font) with the title in A1 alone
  3  a long left-aligned note with empty cells to its right
  4  a right-aligned label in E4 with empty cells to its left
  5  a note in A5 blocked by a value in C5
  6  a centred label in D6
  7  a number in A7 wider than its column, which does not spill
Column F carries a column format (a pale fill). Rows 1 and 2 are frozen.

A second sheet, Unfrozen, is the budget-drs banner as written: no frozen
panes, a narrow column A (2 characters), and the same row format and title.
"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

out = sys.argv[1] if len(sys.argv) > 1 else 'row-format-spill.xlsx'
wb = Workbook()
ws = wb.active
ws.title = 'Budget'
navy = PatternFill('solid', fgColor='1F3864')
white = Font(bold=True, color='FFFFFF', size=13)
for col in 'ABCDEFGH':
    ws.column_dimensions[col].width = 11
ws.column_dimensions['F'].fill = PatternFill('solid', fgColor='FFF2CC')

ws.row_dimensions[1].fill = navy
ws.row_dimensions[1].font = white
ws['A1'] = 'Average daily rate by service line, FY2027 projections'
ws['A1'].fill = navy
ws['A1'].font = white

for i, h in enumerate(['Line', 'FY25', 'FY26', 'FY27', 'Change', 'Note', 'Owner', 'Status'], 1):
    ws.cell(2, i, h).font = Font(bold=True)
ws['A3'] = 'A long left-aligned note runs across the empty cells to its right'
ws['E4'] = 'Right-aligned label'
ws['E4'].alignment = Alignment(horizontal='right')
ws['A5'] = 'A note stopped by a value two cells over'
ws['C5'] = 42
ws['D6'] = 'Centred label spills both ways'
ws['D6'].alignment = Alignment(horizontal='center')
ws['A7'] = 123456789012345
ws['H8'] = 'end'
ws.freeze_panes = 'A3'

un = wb.create_sheet('Unfrozen')
un.column_dimensions['A'].width = 2
for col in 'BCDEFG':
    un.column_dimensions[col].width = 12
un.row_dimensions[1].fill = navy
un.row_dimensions[1].font = white
un['A1'] = 'Average daily rate by service line, FY2027 projections'
un['A1'].fill = navy
un['A1'].font = white
un['B3'] = 'Fiscal year'
un['G3'] = 'end'
wb.save(out)
