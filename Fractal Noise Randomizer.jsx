// Original panel: Fractal Noise Randomizer by Codex
(function (host) {
    var effectName = "ADBE Fractal Noise";
    var title = "分形噪波随机器";
    var fields = [
        ["分形类型", "0001", "menu", 17],
        ["杂色类型", "0002", "menu", 4],
        ["对比度", "0004", "delta", 100, 65, 160],
        ["亮度", "0005", "delta", 75, -20, 20],
        ["旋转", "0008", "delta", 180, -180, 180],
        ["缩放", "0010", "range", 0, 20, 600],
        ["复杂度", "0015", "delta", 3, 2, 8],
        ["子影响 (%)", "0017", "delta", 45, 25, 100],
        ["子缩放", "0018", "scale", 3, 30, 85],
        ["子旋转", "0019", "delta", 180, -180, 180]
    ];

    function parameter(effect, suffix) {
        return effect.property(effectName + "-" + suffix);
    }

    function findEffects(layers) {
        var found = [];
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            var effects = layer.property("ADBE Effect Parade");
            if (!effects) continue;
            var selected = {};
            var restrict = false;
            var properties = layer.selectedProperties;
            for (var p = 0; p < properties.length; p++) {
                var item = properties[p];
                while (item && item.matchName !== effectName) item = item.parentProperty;
                if (item) {
                    selected[item.propertyIndex] = true;
                    restrict = true;
                }
            }
            for (var j = 1; j <= effects.numProperties; j++) {
                var effect = effects.property(j);
                if (effect.matchName === effectName && (!restrict || selected[j])) {
                    found.push({ effect: effect, locked: layer.locked });
                }
            }
        }
        return found;
    }

    function vary(prop, field, strength) {
        if (!prop || prop.numKeys > 0 || prop.expressionEnabled) return -1;
        var value = prop.value;
        if (typeof value !== "number") return -1;
        var kind = field[2];
        var span = field[3];
        var min = prop.hasMin ? prop.minValue : -Infinity;
        var max = prop.hasMax ? prop.maxValue : Infinity;
        var next;
        if (kind === "menu") {
            var first = min > 0 && isFinite(min) ? Math.ceil(min) : 1;
            var last = Math.min(Math.floor(max), span);
            var options = [];
            var currentAllowed = false;
            for (var choice = first; choice <= last; choice++) {
                // AE 23.6 renders these variants nearly white or as sparse dots under tested settings.
                if (field[1] === "0001" && (choice === 5 || choice === 6 || choice === 10 || choice === 15 || choice === 16)) continue;
                if (choice === value) currentAllowed = true;
                else options.push(choice);
            }
            if (Math.random() >= strength && currentAllowed) return 0;
            if (!options.length) return 0;
            next = options[Math.floor(Math.random() * options.length)];
        } else {
            min = Math.max(min, field[4]);
            max = Math.min(max, field[5]);
            if (min > max) return -1;
            var center = Math.max(min, Math.min(max, value));
            var draw = Math.random();
            var direction = (2 * draw - 1) * strength;
            if (kind === "range") {
                var target = min + (max - min) * draw;
                next = center + (target - center) * strength;
            } else {
                next = kind === "scale" ? center * Math.pow(span, direction) : center + span * direction;
            }
            // Reflect overshoot so repeated clicks do not stick to a limit.
            var width = max - min;
            if (width > 0) {
                var offset = ((next - min) % (2 * width) + 2 * width) % (2 * width);
                next = min + Math.min(offset, 2 * width - offset);
            }
        }
        next = Math.max(min, Math.min(max, next));
        if (Math.abs(next - value) < 0.000001) return 0;
        prop.setValue(next);
        return 1;
    }

    function repairSelected(comp) {
        var found = findEffects(comp.selectedLayers);
        var count = 0;
        app.beginUndoGroup("修复分形噪波灰点");
        try {
            for (var i = 0; i < found.length; i++) {
                if (found[i].locked) continue;
                var type = parameter(found[i].effect, "0001");
                if (!type || type.numKeys > 0 || type.expressionEnabled) continue;
                type.setValue(type.value === 1 ? 3 : 1);
                count++;
            }
        } finally {
            app.endUndoGroup();
        }
        return count ? "已切换 " + count + " 个分形类型。" : "未找到可切换的分形类型。";
    }

    function undoLast() {
        app.executeCommand(16); // Edit > Undo
    }

    function run(comp, enabled, percent) {
        var found = findEffects(comp.selectedLayers);
        var added = null;
        var changed = 0;
        var skipped = 0;
        var touched = 0;
        app.beginUndoGroup(title);
        try {
            if (!found.length) {
                added = comp.layers.addSolid([0.5, 0.5, 0.5], "分形噪波", comp.width,
                    comp.height, comp.pixelAspect, comp.duration);
                found.push({ effect: added.property("ADBE Effect Parade").addProperty(effectName), locked: false });
            }
            for (var i = 0; i < found.length && percent > 0; i++) {
                if (found[i].locked) {
                    skipped++;
                    continue;
                }
                var effect = found[i].effect;
                var effectChanged = false;
                for (var j = 0; j < fields.length; j++) {
                    if (!enabled[j]) continue;
                    var field = fields[j];
                    var suffixes = [field[1]];
                    if (field[1] === "0010") {
                        var uniform = parameter(effect, "0009");
                        if (uniform && !uniform.value) suffixes = ["0011", "0012"];
                    }
                    for (var k = 0; k < suffixes.length; k++) {
                        var result;
                        try {
                            result = vary(parameter(effect, suffixes[k]), field, percent / 100);
                        } catch (error) {
                            result = -1;
                        }
                        if (result < 0) skipped++;
                        if (result > 0) {
                            changed++;
                            effectChanged = true;
                        }
                    }
                }
                if (effectChanged) touched++;
            }
            if (added) {
                var selectedLayers = comp.selectedLayers;
                for (var n = 0; n < selectedLayers.length; n++) selectedLayers[n].selected = false;
                added.selected = true;
            }
        } catch (error) {
            if (added) {
                var footage = added.source;
                added.remove();
                if (footage && !footage.usedIn.length) footage.remove();
            }
            throw error;
        } finally {
            app.endUndoGroup();
        }
        return (added ? "已生成" : "更新 " + touched + " 个效果") + "，改动 " + changed +
            " 项" + (skipped ? "，略过 " + skipped + " 项" : "。");
    }

    var panel = host instanceof Panel ? host : new Window("palette", title, undefined, { resizeable: true });
    panel.orientation = "column";
    panel.alignChildren = ["fill", "top"];
    panel.margins = 12;
    panel.spacing = 9;

    var strengthRow = panel.add("group");
    strengthRow.add("statictext", undefined, "随机强度");
    var slider = strengthRow.add("slider", undefined, 40, 0, 100);
    slider.alignment = ["fill", "center"];
    slider.minimumSize.width = 72;
    var percent = strengthRow.add("statictext", undefined, "40%");
    percent.characters = 5;
    slider.onChanging = slider.onChange = function () {
        percent.text = Math.round(slider.value) + "%";
    };

    var options = panel.add("panel", undefined, "随机参数");
    options.orientation = "row";
    options.alignChildren = ["fill", "top"];
    options.margins = 10;
    var columns = [options.add("group"), options.add("group")];
    for (var c = 0; c < columns.length; c++) {
        columns[c].orientation = "column";
        columns[c].alignChildren = ["left", "center"];
    }
    var checks = [];
    for (var i = 0; i < fields.length; i++) {
        var check = columns[i % 2].add("checkbox", undefined, fields[i][0]);
        check.value = i >= 2;
        checks.push(check);
    }

    var button = panel.add("button", undefined, "生成 / 随机化");
    var actions = panel.add("group");
    actions.alignChildren = ["fill", "center"];
    var repairButton = actions.add("button", undefined, "修复灰点");
    repairButton.helpTip = "切换选中效果的分形类型，可撤回";
    var undoButton = actions.add("button", undefined, "撤回（AE）");
    var status = panel.add("statictext", undefined, "请选择合成。", { truncate: "end" });
    status.preferredSize.width = 245;
    repairButton.onClick = function () {
        var comp = app.project && app.project.activeItem;
        if (!(comp instanceof CompItem)) {
            status.text = "请先打开一个合成。";
            return;
        }
        try {
            status.text = repairSelected(comp);
        } catch (error) {
            alert(title + "\n" + error.toString());
        }
    };
    undoButton.helpTip = "撤回 AE 撤销记录中的最近一步";
    undoButton.onClick = function () {
        undoLast();
        status.text = "已调用 AE 撤回。";
    };
    button.onClick = function () {
        var comp = app.project && app.project.activeItem;
        if (!(comp instanceof CompItem)) {
            status.text = "请先打开一个合成。";
            return;
        }
        var enabled = [];
        for (var i = 0; i < checks.length; i++) enabled.push(checks[i].value);
        try {
            status.text = run(comp, enabled, Math.round(slider.value));
        } catch (error) {
            status.text = "操作失败，请查看提示。";
            alert(title + "\n" + error.toString());
        }
    };
    panel.onResizing = panel.onResize = function () { this.layout.resize(); };
    panel.layout.layout(true);
    if (panel instanceof Window) {
        panel.center();
        panel.show();
    }
}(this));






